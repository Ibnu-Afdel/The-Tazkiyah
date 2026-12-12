import { describe, expect, it } from 'vitest'
import {
  checkinComplete,
  mergeCheckin,
  nextPrayer,
  parseCheckin,
  recordedPrayers,
} from '@shared/checkin'

describe('daily check-in', () => {
  it('records prayers one at a time and completes on the fifth', () => {
    let habits: string[] = []
    const steps = ['fajr', 'dhuhr', 'asr', 'maghrib']
    for (const p of steps) {
      const r = mergeCheckin(habits, [...habits, p])
      expect(r.completedNow).toBe(false)
      habits = r.habits
    }
    expect(nextPrayer(habits)).toBe('isha')
    expect(checkinComplete(habits)).toBe(false)
    const last = mergeCheckin(habits, [...habits, 'isha'])
    expect(last.completedNow).toBe(true)
    expect(checkinComplete(last.habits)).toBe(true)
    expect(nextPrayer(last.habits)).toBeNull()
  })

  it('keeps the five prayers once complete, so the XP is earned once', () => {
    const done = ['fajr', 'dhuhr', 'asr', 'maghrib', 'isha', 'quran']
    const removed = mergeCheckin(done, ['fajr', 'quran'])
    expect(checkinComplete(removed.habits)).toBe(true)
    expect(removed.completedNow).toBe(false)
  })

  it('lets a prayer be undone before the day is complete', () => {
    const r = mergeCheckin(['fajr', 'dhuhr'], ['fajr'])
    expect(recordedPrayers(r.habits)).toEqual(['fajr'])
  })

  it('reads stored check-ins defensively', () => {
    expect(parseCheckin(null)).toEqual([])
    expect(parseCheckin('nope')).toEqual([])
    expect(parseCheckin('["fajr"]')).toEqual(['fajr'])
  })
})
