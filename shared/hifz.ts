import { addDaysToGregorian, formatLocalDate, parseLocalDate } from './calendar'
import type { HifzGrade } from './types'

export const HIFZ_MIN_EASE = 1.3
export const HIFZ_DEFAULT_EASE = 2.5

export interface HifzScheduleState {
  intervalDays: number
  ease: number
  reviews: number
  lapses: number
}

export interface HifzScheduleOutcome extends HifzScheduleState {
  dueDate: string
}

/**
 * Pure SM-2 style spaced-repetition update for surah memorisation reviews.
 */
export function scheduleHifzReview(
  current: HifzScheduleState,
  grade: HifzGrade,
  todayLocalDate: string,
): HifzScheduleOutcome {
  let ease = Math.max(HIFZ_MIN_EASE, current.ease || HIFZ_DEFAULT_EASE)
  let intervalDays = Math.max(0, current.intervalDays)
  let reviews = current.reviews
  let lapses = current.lapses

  if (grade === 'again') {
    intervalDays = 1
    lapses += 1
    ease = Math.max(HIFZ_MIN_EASE, Math.round((ease - 0.2) * 100) / 100)
  } else {
    reviews += 1
    if (grade === 'hard') {
      intervalDays = intervalDays === 0 ? 1 : Math.max(1, Math.round(intervalDays * 1.2))
      ease = Math.max(HIFZ_MIN_EASE, Math.round((ease - 0.15) * 100) / 100)
    } else if (grade === 'good') {
      if (intervalDays === 0) intervalDays = 1
      else if (intervalDays === 1) intervalDays = 6
      else intervalDays = Math.max(1, Math.round(intervalDays * ease))
    } else {
      // easy
      if (intervalDays === 0) intervalDays = 4
      else if (intervalDays === 1) intervalDays = 7
      else intervalDays = Math.max(2, Math.round(intervalDays * ease * 1.3))
      ease = Math.round((ease + 0.15) * 100) / 100
    }
  }

  const dueDate = formatLocalDate(addDaysToGregorian(parseLocalDate(todayLocalDate), intervalDays))
  return {
    intervalDays,
    ease,
    reviews,
    lapses,
    dueDate,
  }
}
