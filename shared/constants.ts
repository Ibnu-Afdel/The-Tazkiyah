import type { DailyGoal } from './types'

export const CHECKIN_XP = 10
export const CHECKIN_HABITS = [
  'fajr',
  'dhuhr',
  'asr',
  'maghrib',
  'isha',
  'morning_adhkar',
  'evening_adhkar',
  'quran',
  'fasting',
  'charity',
] as const
export type CheckinHabit = (typeof CHECKIN_HABITS)[number]

export const LESSON_BASE_XP = 10
export const LESSON_FIRST_TRY_XP = 2
export const LESSON_MAX_SCORED_QUESTIONS = 5
export const LESSON_PERFECT_BONUS_XP = 5

export const QUICK_REVIEW_MIN_LESSONS = 3
export const QUICK_REVIEW_QUESTION_COUNT = 5
export const QUICK_REVIEW_PASS_COUNT = 3
export const QUICK_REVIEW_PASS_XP = 20
export const QUICK_REVIEW_BASE_XP = 10

export const CHAPTER_REVIEW_XP = 40
export const CHAPTER_REVIEW_PASS_RATIO = 0.7

export const LEAGUE_DAILY_XP_CAP = 150

export const MAX_LEVEL = 99
export const LEVEL_BASE_STEP = 50
export const LEVEL_INCREMENT_STEP = 25

export const DAILY_GOALS: readonly DailyGoal[] = [20, 30, 50]
export const DEFAULT_DAILY_GOAL: DailyGoal = 30

export const DEFAULT_FREEZES = 1
export const MAX_FREEZES = 3
export const MAX_FREEZES_WITH_SEASON = 5
export const FREEZE_MILESTONE_INTERVAL = 7

export const REPAIR_MIN_STREAK = 3
export const REPAIR_GOAL_MULTIPLIER = 2
export const MAX_REST_DAYS_PER_MONTH = 5
export const STREAK_MILESTONES = [3, 7, 14, 30, 50, 100, 200, 365] as const
