import { addDaysToGregorian, diffLocalDays, formatLocalDate, parseLocalDate } from './calendar'
import {
  FREEZE_MILESTONE_INTERVAL,
  MAX_FREEZES,
  MAX_REST_DAYS_PER_MONTH,
  REPAIR_GOAL_MULTIPLIER,
  REPAIR_MIN_STREAK,
  STREAK_MILESTONES,
} from './constants'
import type { DailyGoal, DayStatus } from './types'

export interface StreakState {
  streakCurrent: number
  streakBest: number
  streakLastMet: string | null
  freezes: number
  repairOpen: boolean
  repairDate: string | null
  repairTarget: number | null
  restUsed: number
  restPeriod: string | null
}

export interface SettleDayUpdate {
  localDate: string
  status: Extract<DayStatus, 'frozen' | 'missed'>
}

export interface SettleResult {
  next: StreakState
  changed: boolean
  dayUpdates: SettleDayUpdate[]
  event: 'freeze_used' | 'repair_opened' | 'streak_lost' | null
}

export function normalizeRestPeriod(state: StreakState, currentHijriPeriod: string): StreakState {
  if (state.restPeriod === currentHijriPeriod) {
    return state
  }
  return {
    ...state,
    restUsed: 0,
    restPeriod: currentHijriPeriod,
  }
}

export function settleStreakForDay(
  rawState: StreakState,
  todayLocalDate: string,
  dailyGoal: DailyGoal,
  currentHijriPeriod: string,
  dayStatusByDate: Readonly<Record<string, DayStatus | undefined>>,
): SettleResult {
  const normalized = normalizeRestPeriod(rawState, currentHijriPeriod)
  let changed =
    normalized.restPeriod !== rawState.restPeriod || normalized.restUsed !== rawState.restUsed
  const next: StreakState = { ...normalized }
  const dayUpdates: SettleDayUpdate[] = []
  let event: SettleResult['event'] = null

  // If a previous day's repair window expired without reaching repair_target, streak is lost.
  if (next.repairOpen && next.repairDate && next.repairDate < todayLocalDate) {
    next.repairOpen = false
    next.repairDate = null
    next.repairTarget = null
    next.streakCurrent = 0
    changed = true
    event = 'streak_lost'
  }

  if (!next.streakLastMet) {
    return { next, changed, dayUpdates, event }
  }

  const gap = diffLocalDays(todayLocalDate, next.streakLastMet)
  if (gap <= 1) {
    return { next, changed, dayUpdates, event }
  }

  // If repair is already open for today, do not re-settle the gap.
  if (next.repairOpen && next.repairDate === todayLocalDate) {
    return { next, changed, dayUpdates, event }
  }

  const lastMetGregorian = parseLocalDate(next.streakLastMet)
  const uncoveredDates: string[] = []
  for (let offset = 1; offset < gap; offset++) {
    const dateStr = formatLocalDate(addDaysToGregorian(lastMetGregorian, offset))
    const status = dayStatusByDate[dateStr]
    if (status !== 'met' && status !== 'rest' && status !== 'frozen') {
      uncoveredDates.push(dateStr)
    }
  }

  if (uncoveredDates.length === 0) {
    return { next, changed, dayUpdates, event }
  }

  if (uncoveredDates.length === 1) {
    if (next.freezes >= 1) {
      next.freezes -= 1
      dayUpdates.push({ localDate: uncoveredDates[0]!, status: 'frozen' })
      changed = true
      event = 'freeze_used'
    } else if (next.streakCurrent >= REPAIR_MIN_STREAK) {
      next.repairOpen = true
      next.repairDate = todayLocalDate
      next.repairTarget = dailyGoal * REPAIR_GOAL_MULTIPLIER
      changed = true
      event = 'repair_opened'
    } else {
      next.streakCurrent = 0
      dayUpdates.push({ localDate: uncoveredDates[0]!, status: 'missed' })
      changed = true
      event = 'streak_lost'
    }
    return { next, changed, dayUpdates, event }
  }

  // uncoveredDates.length >= 2 (g >= 3 with uncovered days)
  if (next.freezes >= uncoveredDates.length) {
    next.freezes -= uncoveredDates.length
    for (const dateStr of uncoveredDates) {
      dayUpdates.push({ localDate: dateStr, status: 'frozen' })
    }
    changed = true
    event = 'freeze_used'
  } else {
    next.streakCurrent = 0
    for (const dateStr of uncoveredDates) {
      dayUpdates.push({ localDate: dateStr, status: 'missed' })
    }
    changed = true
    event = 'streak_lost'
  }

  return { next, changed, dayUpdates, event }
}

export interface XpStreakResult {
  next: StreakState
  todayStatus: DayStatus
  milestoneReached: number | null
  freezeEarned: boolean
  repaired: boolean
}

/** A day is met when its XP reaches the goal, or when a lesson or review was finished (D-017). */
export function applyXpToStreak(
  state: StreakState,
  todayLocalDate: string,
  newTodayXp: number,
  dailyGoal: DailyGoal,
  currentTodayStatus: DayStatus,
  learningDone = false,
): XpStreakResult {
  const next: StreakState = { ...state }
  let todayStatus: DayStatus = currentTodayStatus
  let milestoneReached: number | null = null
  let freezeEarned = false
  let repaired = false

  if (next.repairOpen && next.repairDate === todayLocalDate) {
    const target = next.repairTarget ?? dailyGoal * REPAIR_GOAL_MULTIPLIER
    if (newTodayXp >= target) {
      next.repairOpen = false
      next.repairDate = null
      next.repairTarget = null
      next.streakCurrent += 1
      next.streakBest = Math.max(next.streakBest, next.streakCurrent)
      next.streakLastMet = todayLocalDate
      todayStatus = 'met'
      repaired = true
    } else {
      return { next, todayStatus, milestoneReached, freezeEarned, repaired }
    }
  } else if ((newTodayXp >= dailyGoal || learningDone) && next.streakLastMet !== todayLocalDate) {
    next.streakCurrent += 1
    next.streakBest = Math.max(next.streakBest, next.streakCurrent)
    next.streakLastMet = todayLocalDate
    todayStatus = 'met'
  } else {
    return { next, todayStatus, milestoneReached, freezeEarned, repaired }
  }

  if ((STREAK_MILESTONES as readonly number[]).includes(next.streakCurrent)) {
    milestoneReached = next.streakCurrent
  }

  if (next.streakCurrent > 0 && next.streakCurrent % FREEZE_MILESTONE_INTERVAL === 0) {
    if (next.freezes < MAX_FREEZES) {
      next.freezes += 1
      freezeEarned = true
    }
  }

  return { next, todayStatus, milestoneReached, freezeEarned, repaired }
}

export function applyRestDay(
  rawState: StreakState,
  todayLocalDate: string,
  currentHijriPeriod: string,
  currentTodayStatus: DayStatus,
):
  | { ok: true; next: StreakState }
  | { ok: false; code: 'already_met' | 'already_rest' | 'no_rest_days_left' } {
  if (currentTodayStatus === 'met') {
    return { ok: false, code: 'already_met' }
  }
  if (currentTodayStatus === 'rest') {
    return { ok: false, code: 'already_rest' }
  }

  const normalized = normalizeRestPeriod(rawState, currentHijriPeriod)
  if (normalized.restUsed >= MAX_REST_DAYS_PER_MONTH) {
    return { ok: false, code: 'no_rest_days_left' }
  }

  const next: StreakState = {
    ...normalized,
    restUsed: normalized.restUsed + 1,
    restPeriod: currentHijriPeriod,
  }

  if (next.repairOpen && next.repairDate === todayLocalDate) {
    next.repairOpen = false
    next.repairDate = null
    next.repairTarget = null
  }

  return { ok: true, next }
}
