import { describe, expect, it } from 'vitest'
import { calculateKhatmProgress, TOTAL_MUSHAF_PAGES } from '@shared/khatm'
import { khatmPageToTarget, MUSHAF_JUZ_STARTS } from '@shared/mushafJuz'

describe('khatm planner math', () => {
  it('computes initial pace for 29-day khatm on Ramadan day 1 with 0 behind', () => {
    const res = calculateKhatmProgress({
      targetDay: 29,
      pagesRead: 0,
      currentRamadanDay: 1,
    })
    expect(res.targetDay).toBe(29)
    expect(res.pagesRead).toBe(0)
    expect(res.pagesPerDay).toBe(21)
    expect(res.pagesToday).toBe(21)
    expect(res.behindBy).toBe(0)
  })

  it('tracks behindBy from prior days and recalculates pagesToday catch-up', () => {
    const res = calculateKhatmProgress({
      targetDay: 30,
      pagesRead: 40,
      currentRamadanDay: 5,
    })
    // Before day 5 (days 1..4 of 30): ceil(604 * 4 / 30) = 81 -> behind by 41
    expect(res.behindBy).toBe(41)
    // Remaining 564 pages over days 5..30 (26 days) -> ceil(564 / 26) = 22
    expect(res.pagesToday).toBe(22)
  })

  it('returns 0 pagesToday and 0 behindBy once completed', () => {
    const res = calculateKhatmProgress({
      targetDay: 29,
      pagesRead: TOTAL_MUSHAF_PAGES,
      currentRamadanDay: 20,
    })
    expect(res.pagesToday).toBe(0)
    expect(res.behindBy).toBe(0)
  })

  it('clamps out-of-range inputs safely', () => {
    const res = calculateKhatmProgress({
      targetDay: 45,
      pagesRead: 999,
      currentRamadanDay: 30,
    })
    expect(res.targetDay).toBe(30)
    expect(res.pagesRead).toBe(604)
    expect(res.pagesToday).toBe(0)
  })

  it('maps Mushaf pages across all 30 Juz boundaries accurately', () => {
    expect(MUSHAF_JUZ_STARTS).toHaveLength(30)
    expect(khatmPageToTarget(1)).toEqual({ juz: 1, surah: 1, ayah: 1 })
    expect(khatmPageToTarget(21)).toEqual({ juz: 1, surah: 1, ayah: 1 })
    expect(khatmPageToTarget(22)).toEqual({ juz: 2, surah: 2, ayah: 142 })
    expect(khatmPageToTarget(201)).toEqual({ juz: 11, surah: 9, ayah: 93 })
    expect(khatmPageToTarget(582)).toEqual({ juz: 30, surah: 78, ayah: 1 })
    expect(khatmPageToTarget(999)).toEqual({ juz: 30, surah: 78, ayah: 1 })
  })
})
