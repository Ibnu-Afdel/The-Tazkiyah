import { describe, expect, it } from 'vitest'
import {
  approximateKm,
  canJoinAudience,
  computePlaceIftarTimes,
  generateDemoIftars,
  hasEnoughSeats,
  haversineKm,
  isValidAreaName,
  parseDemoIftarId,
  roundAreaCoord,
} from '@shared/iftar'

describe('shared iftar rules', () => {
  it('rounds coordinates to 0.01 degrees (~1 km) and computes Haversine distances', () => {
    expect(roundAreaCoord(9.0192)).toBe(9.02)
    expect(roundAreaCoord(38.7525)).toBe(38.75)

    // ~1.57 km between two Addis points
    const km = haversineKm(9.02, 38.75, 9.034, 38.75)
    expect(km).toBeGreaterThan(1.4)
    expect(km).toBeLessThan(1.8)
    expect(approximateKm(0.3)).toBe(1)
    expect(approximateKm(2.6)).toBe(3)
  })

  it('matches audience rules with seekerKind and enforces seat capacity', () => {
    expect(canJoinAudience('anyone', null)).toEqual({
      allowed: false,
      reason: 'needs_seeker_kind',
    })
    expect(canJoinAudience('brothers', 'brother')).toEqual({ allowed: true })
    expect(canJoinAudience('brothers', 'sister')).toEqual({
      allowed: false,
      reason: 'audience_mismatch',
    })
    expect(canJoinAudience('sisters', 'sister')).toEqual({ allowed: true })
    expect(canJoinAudience('sisters', 'brother')).toEqual({
      allowed: false,
      reason: 'audience_mismatch',
    })
    expect(canJoinAudience('families', 'sister')).toEqual({ allowed: true })
    expect(canJoinAudience('anyone', 'brother')).toEqual({ allowed: true })

    expect(hasEnoughSeats(4, 2, 2)).toBe(true)
    expect(hasEnoughSeats(4, 3, 2)).toBe(false)
    expect(hasEnoughSeats(10, 0, 5)).toBe(false) // > max 4 people per request
  })

  it('validates area labels with length, digit (>3) rule, and blocklist', () => {
    expect(isValidAreaName('Bole, near Edna Mall')).toBe(true)
    expect(isValidAreaName('Exit 12 West')).toBe(true)
    expect(isValidAreaName('AB')).toBe(false)
    expect(isValidAreaName('A'.repeat(41))).toBe(false)
    expect(isValidAreaName('House 12345 Street')).toBe(false)
    expect(isValidAreaName('Call 0911223344')).toBe(false)
    expect(isValidAreaName('Contact test@example.com')).toBe(false)
  })

  it('computes iftar Maghrib time and default 20-minute prior meet time', () => {
    const times = computePlaceIftarTimes({
      lat: 9.02,
      lon: 38.75,
      localDate: '2026-03-01',
      tz: 'Africa/Addis_Ababa',
    })
    expect(times.iftarTime).toMatch(/^\d{2}:\d{2}$/)
    expect(times.meetTime).toMatch(/^\d{2}:\d{2}$/)
    expect(times.meetTime).not.toBe(times.iftarTime)
  })

  it('generates deterministic demo iftars inside 1-10 km and round-trips demo IDs', () => {
    const listA = generateDemoIftars({
      lat: 9.021,
      lon: 38.752,
      date: '2026-03-01',
      hijriDay: 11,
      tz: 'Africa/Addis_Ababa',
    })
    const listB = generateDemoIftars({
      lat: 9.021,
      lon: 38.752,
      date: '2026-03-01',
      hijriDay: 11,
      tz: 'Africa/Addis_Ababa',
    })
    expect(listA.length).toBeGreaterThanOrEqual(6)
    expect(listA.length).toBeLessThanOrEqual(8)
    expect(listA).toEqual(listB)
    for (const item of listA) {
      expect(item.demo).toBe(true)
      expect(item.distanceKm).toBeGreaterThanOrEqual(1)
      expect(item.distanceKm).toBeLessThanOrEqual(10)
      const parsed = parseDemoIftarId(item.id)
      expect(parsed).not.toBeNull()
      expect(parsed?.date).toBe('2026-03-01')
    }
  })
})
