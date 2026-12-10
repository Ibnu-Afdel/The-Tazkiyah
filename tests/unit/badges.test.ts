import { describe, expect, it } from 'vitest'
import { evaluateUserBadges } from '@shared/badges'

describe('badges evaluation rules', () => {
  it('awards badges cleanly based on lessons, streak, XP, and hifz milestones', () => {
    const empty = evaluateUserBadges({
      lessonsCompleted: 0,
      streakBest: 0,
      xpTotal: 0,
      hifzCount: 0,
    })
    expect(empty.every((b) => !b.earned)).toBe(true)

    const progressed = evaluateUserBadges({
      lessonsCompleted: 10,
      streakBest: 12,
      xpTotal: 620,
      hifzCount: 2,
    })
    expect(progressed.find((b) => b.id === 'first_lesson')?.earned).toBe(true)
    expect(progressed.find((b) => b.id === 'lessons_10')?.earned).toBe(true)
    expect(progressed.find((b) => b.id === 'streak_7')?.earned).toBe(true)
    expect(progressed.find((b) => b.id === 'streak_30')?.earned).toBe(false)
    expect(progressed.find((b) => b.id === 'xp_500')?.earned).toBe(true)
    expect(progressed.find((b) => b.id === 'hifz_1')?.earned).toBe(true)
  })
})
