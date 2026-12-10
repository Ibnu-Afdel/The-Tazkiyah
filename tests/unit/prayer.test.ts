import { describe, expect, it } from 'vitest'
import { CITIES } from '@shared/cities'
import {
  computePrayerTimes,
  computeQiblaBearing,
  formatCountdown,
  formatPrayerClock,
  getNextPrayer,
  roundCoord2,
} from '@shared/prayer'

describe('shared/prayer', () => {
  it('computes five prayer times in order and Hanafi Asr later than standard', () => {
    const standard = computePrayerTimes({
      lat: 9.03,
      lon: 38.74,
      localDate: '2026-12-09',
      method: 'MWL',
      asrMethod: 'standard',
    })
    const hanafi = computePrayerTimes({
      lat: 9.03,
      lon: 38.74,
      localDate: '2026-12-09',
      method: 'MWL',
      asrMethod: 'hanafi',
    })

    expect(standard.fajr.getTime()).toBeLessThan(standard.dhuhr.getTime())
    expect(standard.dhuhr.getTime()).toBeLessThan(standard.asr.getTime())
    expect(standard.asr.getTime()).toBeLessThan(standard.maghrib.getTime())
    expect(standard.maghrib.getTime()).toBeLessThan(standard.isha.getTime())
    expect(hanafi.asr.getTime()).toBeGreaterThan(standard.asr.getTime())
  })

  it('finds next prayer and rolls over to next day Fajr after Isha', () => {
    const opts = {
      lat: 9.03,
      lon: 38.74,
      localDate: '2026-12-09',
      method: 'MWL' as const,
      asrMethod: 'standard' as const,
    }
    const times = computePrayerTimes(opts)

    const beforeDhuhr = new Date(times.dhuhr.getTime() - 30 * 60_000)
    const next1 = getNextPrayer(opts, beforeDhuhr)
    expect(next1.name).toBe('dhuhr')
    expect(formatCountdown(next1.remainingMs)).toEqual({ hours: 0, minutes: 30 })

    const afterIsha = new Date(times.isha.getTime() + 10 * 60_000)
    const next2 = getNextPrayer(opts, afterIsha)
    expect(next2.name).toBe('fajr')
    expect(next2.time.getTime()).toBeGreaterThan(afterIsha.getTime())
  })

  it('formats prayer clock in target timezone and rounds coordinates', () => {
    const times = computePrayerTimes({
      lat: 21.42,
      lon: 39.83,
      localDate: '2026-12-09',
      method: 'UQ',
      asrMethod: 'standard',
    })
    expect(formatPrayerClock(times.maghrib, 'Asia/Riyadh')).toMatch(/^\d{2}:\d{2}$/)
    expect(roundCoord2(9.0349)).toBe(9.03)
    expect(CITIES.length).toBeGreaterThanOrEqual(20)
  })

  it('computes Qibla great-circle bearing accurately around the globe', () => {
    // Addis Ababa -> slightly east of north (~5 deg)
    const addis = computeQiblaBearing(9.03, 38.74)
    expect(addis).toBeGreaterThan(2)
    expect(addis).toBeLessThan(8)
    // London -> ESE (~119 deg)
    const london = computeQiblaBearing(51.51, -0.13)
    expect(london).toBeGreaterThan(117)
    expect(london).toBeLessThan(121)
    // Tokyo -> WNW (~293 deg)
    const tokyo = computeQiblaBearing(35.68, 139.77)
    expect(tokyo).toBeGreaterThan(291)
    expect(tokyo).toBeLessThan(295)
  })
})
