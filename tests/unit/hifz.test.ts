import { describe, expect, it } from 'vitest'
import { HIFZ_DEFAULT_EASE, HIFZ_MIN_EASE, scheduleHifzReview } from '@shared/hifz'

describe('hifz spaced repetition scheduling', () => {
  it('progresses good reviews 1d -> 6d -> ease multiple', () => {
    const first = scheduleHifzReview(
      { intervalDays: 0, ease: HIFZ_DEFAULT_EASE, reviews: 0, lapses: 0 },
      'good',
      '2026-12-10',
    )
    expect(first).toEqual({
      intervalDays: 1,
      ease: 2.5,
      reviews: 1,
      lapses: 0,
      dueDate: '2026-12-11',
    })

    const second = scheduleHifzReview(first, 'good', '2026-12-11')
    expect(second.intervalDays).toBe(6)
    expect(second.dueDate).toBe('2026-12-17')

    const third = scheduleHifzReview(second, 'good', '2026-12-17')
    expect(third.intervalDays).toBe(15)
    expect(third.dueDate).toBe('2027-01-01')
  })

  it('resets interval on again, increments lapses, and clamps ease >= 1.3', () => {
    const res = scheduleHifzReview(
      { intervalDays: 15, ease: 1.35, reviews: 4, lapses: 0 },
      'again',
      '2026-12-10',
    )
    expect(res.intervalDays).toBe(1)
    expect(res.lapses).toBe(1)
    expect(res.ease).toBe(HIFZ_MIN_EASE)
    expect(res.dueDate).toBe('2026-12-11')
  })

  it('increases ease and interval faster on easy', () => {
    const res = scheduleHifzReview(
      { intervalDays: 6, ease: 2.5, reviews: 2, lapses: 0 },
      'easy',
      '2026-12-10',
    )
    expect(res.ease).toBe(2.65)
    expect(res.intervalDays).toBe(20)
    expect(res.dueDate).toBe('2026-12-30')
  })
})
