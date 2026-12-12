import { describe, expect, it } from 'vitest'
import { levelFromXp, xpForLevel } from '@shared/levels'
import { applyRestDay, applyXpToStreak, settleStreakForDay, type StreakState } from '@shared/streak'
import {
  applyLeagueDailyXpCap,
  computeChapterReviewXp,
  computeCheckinXp,
  computeLessonXp,
  computeQuickReviewXp,
} from '@shared/xp'

function baseStreak(overrides: Partial<StreakState> = {}): StreakState {
  return {
    streakCurrent: 0,
    streakBest: 0,
    streakLastMet: null,
    freezes: 1,
    repairOpen: false,
    repairDate: null,
    repairTarget: null,
    restUsed: 0,
    restPeriod: '1448-06',
    ...overrides,
  }
}

describe('shared/xp', () => {
  it('computes lesson XP with first-try cap and perfect bonus, 0 on replay', () => {
    expect(computeCheckinXp().xp).toBe(10)
    expect(computeLessonXp(3, 3, false)).toMatchObject({ xp: 21, perfect: true })
    expect(computeLessonXp(2, 3, false)).toMatchObject({ xp: 14, perfect: false })
    expect(computeLessonXp(6, 6, false)).toMatchObject({ xp: 25, perfect: true })
    expect(computeLessonXp(3, 3, true)).toMatchObject({ xp: 0, perfect: false })
  })

  it('computes quick review, chapter review, and league daily XP cap', () => {
    expect(computeQuickReviewXp(2).xp).toBe(10)
    expect(computeQuickReviewXp(3).xp).toBe(20)

    expect(computeChapterReviewXp(5, 8, false)).toMatchObject({
      passed: false,
      required: 6,
      xp: 0,
    })
    expect(computeChapterReviewXp(6, 8, false)).toMatchObject({
      passed: true,
      required: 6,
      xp: 40,
    })
    expect(computeChapterReviewXp(8, 8, true)).toMatchObject({
      passed: true,
      xp: 0,
    })

    expect(applyLeagueDailyXpCap(140, 25)).toBe(10)
    expect(applyLeagueDailyXpCap(150, 25)).toBe(0)
  })
})

describe('shared/levels', () => {
  it('matches all level XP vectors from 02-FEATURES.md', () => {
    expect(xpForLevel(1)).toBe(0)
    expect(xpForLevel(2)).toBe(50)
    expect(xpForLevel(3)).toBe(125)
    expect(xpForLevel(10)).toBe(1350)
    expect(xpForLevel(30)).toBe(11600)

    expect(levelFromXp(0).level).toBe(1)
    expect(levelFromXp(49).level).toBe(1)
    expect(levelFromXp(50).level).toBe(2)
    expect(levelFromXp(124).level).toBe(2)
    expect(levelFromXp(125).level).toBe(3)
    expect(levelFromXp(1350).level).toBe(10)
    expect(levelFromXp(11600).level).toBe(30)
    expect(levelFromXp(999_999).level).toBe(99)
  })
})

describe('shared/streak', () => {
  it('keeps streak when g <= 1 or yesterday was a rest day', () => {
    const s1 = baseStreak({ streakCurrent: 5, streakBest: 5, streakLastMet: '2026-12-08' })
    expect(settleStreakForDay(s1, '2026-12-09', 30, '1448-06', {})).toMatchObject({
      changed: false,
      event: null,
      next: { streakCurrent: 5 },
    })

    const s2 = baseStreak({ streakCurrent: 5, streakBest: 5, streakLastMet: '2026-12-07' })
    const rested = settleStreakForDay(s2, '2026-12-09', 30, '1448-06', { '2026-12-08': 'rest' })
    expect(rested.next.streakCurrent).toBe(5)
    expect(rested.next.freezes).toBe(1)
  })

  it('uses one freeze when g == 2 and freezes >= 1', () => {
    const s = baseStreak({
      streakCurrent: 4,
      streakBest: 4,
      streakLastMet: '2026-12-07',
      freezes: 2,
    })
    const res = settleStreakForDay(s, '2026-12-09', 30, '1448-06', {})
    expect(res.event).toBe('freeze_used')
    expect(res.next.streakCurrent).toBe(4)
    expect(res.next.freezes).toBe(1)
    expect(res.dayUpdates).toEqual([{ localDate: '2026-12-08', status: 'frozen' }])
  })

  it('opens repair when g == 2, no freezes, and streak >= 3', () => {
    const s = baseStreak({
      streakCurrent: 3,
      streakBest: 5,
      streakLastMet: '2026-12-07',
      freezes: 0,
    })
    const res = settleStreakForDay(s, '2026-12-09', 30, '1448-06', {})
    expect(res.event).toBe('repair_opened')
    expect(res.next.repairOpen).toBe(true)
    expect(res.next.repairDate).toBe('2026-12-09')
    expect(res.next.repairTarget).toBe(60)

    // Earning 30 XP is not enough to complete repair
    const partial = applyXpToStreak(res.next, '2026-12-09', 30, 30, 'open')
    expect(partial.repaired).toBe(false)
    expect(partial.next.repairOpen).toBe(true)

    // Reaching 60 XP repairs and increments streak
    const done = applyXpToStreak(partial.next, '2026-12-09', 60, 30, 'open')
    expect(done.repaired).toBe(true)
    expect(done.next.repairOpen).toBe(false)
    expect(done.next.streakCurrent).toBe(4)
    expect(done.todayStatus).toBe('met')
  })

  it('counts a finished lesson as a met day even below the daily goal', () => {
    const below = applyXpToStreak(baseStreak({}), '2026-12-09', 19, 30, 'open')
    expect(below.todayStatus).toBe('open')
    expect(below.next.streakCurrent).toBe(0)

    const lesson = applyXpToStreak(baseStreak({}), '2026-12-09', 19, 30, 'open', true)
    expect(lesson.todayStatus).toBe('met')
    expect(lesson.next.streakCurrent).toBe(1)
    expect(lesson.next.streakLastMet).toBe('2026-12-09')

    const again = applyXpToStreak(lesson.next, '2026-12-09', 38, 30, 'met', true)
    expect(again.next.streakCurrent).toBe(1)
  })

  it('resets streak when g == 2, no freezes, and streak < 3, preserving streakBest', () => {
    const s = baseStreak({
      streakCurrent: 2,
      streakBest: 9,
      streakLastMet: '2026-12-07',
      freezes: 0,
    })
    const res = settleStreakForDay(s, '2026-12-09', 30, '1448-06', {})
    expect(res.event).toBe('streak_lost')
    expect(res.next.streakCurrent).toBe(0)
    expect(res.next.streakBest).toBe(9)
  })

  it('handles g >= 3 with freezes or streak loss', () => {
    const enoughFreezes = baseStreak({
      streakCurrent: 6,
      streakBest: 6,
      streakLastMet: '2026-12-06',
      freezes: 2,
    })
    const kept = settleStreakForDay(enoughFreezes, '2026-12-09', 30, '1448-06', {})
    expect(kept.event).toBe('freeze_used')
    expect(kept.next.freezes).toBe(0)
    expect(kept.next.streakCurrent).toBe(6)
    expect(kept.dayUpdates).toHaveLength(2)

    const notEnough = baseStreak({
      streakCurrent: 6,
      streakBest: 6,
      streakLastMet: '2026-12-06',
      freezes: 1,
    })
    const lost = settleStreakForDay(notEnough, '2026-12-09', 30, '1448-06', {})
    expect(lost.event).toBe('streak_lost')
    expect(lost.next.streakCurrent).toBe(0)
    expect(lost.next.freezes).toBe(1)
  })

  it('awards freezes at 7-day milestones capped at 3 and enforces 5 rest days per Hijri month', () => {
    const s = baseStreak({
      streakCurrent: 6,
      streakBest: 6,
      streakLastMet: '2026-12-08',
      freezes: 2,
    })
    const m7 = applyXpToStreak(s, '2026-12-09', 30, 30, 'open')
    expect(m7.next.streakCurrent).toBe(7)
    expect(m7.milestoneReached).toBe(7)
    expect(m7.freezeEarned).toBe(true)
    expect(m7.next.freezes).toBe(3)

    const maxedRest = baseStreak({ restUsed: 5, restPeriod: '1448-06' })
    expect(applyRestDay(maxedRest, '2026-12-09', '1448-06', 'open')).toEqual({
      ok: false,
      code: 'no_rest_days_left',
    })

    // New Hijri month resets restUsed
    const newMonthRest = applyRestDay(maxedRest, '2026-12-10', '1448-07', 'open')
    expect(newMonthRest).toMatchObject({ ok: true, next: { restUsed: 1, restPeriod: '1448-07' } })
  })
})
