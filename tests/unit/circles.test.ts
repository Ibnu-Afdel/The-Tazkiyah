import { describe, expect, it } from 'vitest'
import { computeCircleWeeklyGoal, getWeekBounds, isValidCircleName } from '@shared/circles'

describe('circles pure rules', () => {
  it('computes Monday-Sunday week bounds across month boundaries', () => {
    // 2026-12-10 is Thursday -> Monday 2026-12-07 .. Sunday 2026-12-13
    expect(getWeekBounds('2026-12-10')).toEqual({
      weekStart: '2026-12-07',
      weekEnd: '2026-12-13',
    })
    // 2026-12-01 is Tuesday -> Monday 2026-11-30 .. Sunday 2026-12-06
    expect(getWeekBounds('2026-12-01')).toEqual({
      weekStart: '2026-11-30',
      weekEnd: '2026-12-06',
    })
  })

  it('computes cooperative weekly goal as sum(dailyGoals) * 5 and validates names', () => {
    expect(computeCircleWeeklyGoal([20, 30, 50])).toBe(500)
    expect(isValidCircleName('A')).toBe(false)
    expect(isValidCircleName('Al-Kahf Readers')).toBe(true)
    expect(isValidCircleName('x'.repeat(33))).toBe(false)
  })
})
