import { daysForBadge, JOURNEYS, type JourneyId } from './journeys'
import type { BadgeId, UserBadgeItem } from './types'

export const BADGE_IDS: readonly BadgeId[] = [
  'first_lesson',
  'lessons_10',
  'streak_7',
  'streak_30',
  'xp_500',
  'hifz_1',
  ...JOURNEYS.map((j) => `journey_${j.id}` as const),
]

export interface BadgeInputStats {
  lessonsCompleted: number
  streakBest: number
  xpTotal: number
  hifzCount: number
  /** Most days done in any one year's run of each journey. */
  journeyBestDays?: Partial<Record<JourneyId, number>>
}

export function evaluateUserBadges(input: BadgeInputStats): UserBadgeItem[] {
  const earnedMap: Record<BadgeId, boolean> = {
    first_lesson: input.lessonsCompleted >= 1,
    lessons_10: input.lessonsCompleted >= 10,
    streak_7: input.streakBest >= 7,
    streak_30: input.streakBest >= 30,
    xp_500: input.xpTotal >= 500,
    hifz_1: input.hifzCount >= 1,
    journey_muharram10: false,
    journey_shaban_prep: false,
    journey_ramadan30: false,
    journey_dhulhijjah10: false,
  }
  for (const j of JOURNEYS) {
    earnedMap[`journey_${j.id}`] = (input.journeyBestDays?.[j.id] ?? 0) >= daysForBadge(j.days)
  }

  return BADGE_IDS.map((id) => ({
    id,
    earned: earnedMap[id],
  }))
}
