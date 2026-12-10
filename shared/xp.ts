import {
  CHAPTER_REVIEW_PASS_RATIO,
  CHAPTER_REVIEW_XP,
  CHECKIN_XP,
  LEAGUE_DAILY_XP_CAP,
  LESSON_BASE_XP,
  LESSON_FIRST_TRY_XP,
  LESSON_MAX_SCORED_QUESTIONS,
  LESSON_PERFECT_BONUS_XP,
  QUICK_REVIEW_BASE_XP,
  QUICK_REVIEW_PASS_COUNT,
  QUICK_REVIEW_PASS_XP,
} from './constants'

export interface XpBreakdownItem {
  reason: string
  xp: number
}

export interface LessonXpCalculation {
  xp: number
  perfect: boolean
  breakdown: XpBreakdownItem[]
}

export function computeCheckinXp(): { xp: number; breakdown: XpBreakdownItem[] } {
  return {
    xp: CHECKIN_XP,
    breakdown: [{ reason: 'checkin', xp: CHECKIN_XP }],
  }
}

export function computeLessonXp(
  firstTryCorrectCount: number,
  totalQuestions: number,
  isReplay = false,
): LessonXpCalculation {
  if (isReplay) {
    return { xp: 0, perfect: false, breakdown: [] }
  }

  const breakdown: XpBreakdownItem[] = [{ reason: 'lesson_base', xp: LESSON_BASE_XP }]
  const scoredCorrect = Math.min(Math.max(0, firstTryCorrectCount), LESSON_MAX_SCORED_QUESTIONS)
  const questionXp = scoredCorrect * LESSON_FIRST_TRY_XP
  if (questionXp > 0) {
    breakdown.push({ reason: 'first_try_answers', xp: questionXp })
  }

  const perfect = totalQuestions > 0 && firstTryCorrectCount === totalQuestions
  const perfectXp = perfect ? LESSON_PERFECT_BONUS_XP : 0
  if (perfectXp > 0) {
    breakdown.push({ reason: 'perfect_lesson', xp: perfectXp })
  }

  return {
    xp: LESSON_BASE_XP + questionXp + perfectXp,
    perfect,
    breakdown,
  }
}

export function computeQuickReviewXp(correctCount: number): {
  xp: number
  breakdown: XpBreakdownItem[]
} {
  const xp = correctCount >= QUICK_REVIEW_PASS_COUNT ? QUICK_REVIEW_PASS_XP : QUICK_REVIEW_BASE_XP
  return {
    xp,
    breakdown: [{ reason: 'quick_review', xp }],
  }
}

export function computeChapterReviewXp(
  correctCount: number,
  totalQuestions: number,
  alreadyPassed = false,
  passRatio = CHAPTER_REVIEW_PASS_RATIO,
): { passed: boolean; required: number; xp: number; breakdown: XpBreakdownItem[] } {
  const required = Math.ceil(passRatio * totalQuestions)
  const passed = totalQuestions > 0 && correctCount >= required
  const xp = passed && !alreadyPassed ? CHAPTER_REVIEW_XP : 0
  return {
    passed,
    required,
    xp,
    breakdown: xp > 0 ? [{ reason: 'chapter_review', xp }] : [],
  }
}

export function applyLeagueDailyXpCap(currentTodayLeagueXp: number, earnedXp: number): number {
  if (earnedXp <= 0) return 0
  const remaining = Math.max(0, LEAGUE_DAILY_XP_CAP - Math.max(0, currentTodayLeagueXp))
  return Math.min(earnedXp, remaining)
}
