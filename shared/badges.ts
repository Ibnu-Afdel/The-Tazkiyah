import type { BadgeId, UserBadgeItem } from './types'

export const BADGE_IDS: readonly BadgeId[] = [
  'first_lesson',
  'lessons_10',
  'streak_7',
  'streak_30',
  'xp_500',
  'hifz_1',
]

export interface BadgeInputStats {
  lessonsCompleted: number
  streakBest: number
  xpTotal: number
  hifzCount: number
}

export function evaluateUserBadges(input: BadgeInputStats): UserBadgeItem[] {
  const earnedMap: Record<BadgeId, boolean> = {
    first_lesson: input.lessonsCompleted >= 1,
    lessons_10: input.lessonsCompleted >= 10,
    streak_7: input.streakBest >= 7,
    streak_30: input.streakBest >= 30,
    xp_500: input.xpTotal >= 500,
    hifz_1: input.hifzCount >= 1,
  }

  return BADGE_IDS.map((id) => ({
    id,
    earned: earnedMap[id],
  }))
}
