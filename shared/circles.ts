import { addDaysToGregorian, formatLocalDate, parseLocalDate } from './calendar'
import type { CirclePurpose } from './types'

export const CIRCLE_MAX_MEMBERS = 50
export const CIRCLE_MAX_PER_USER = 5
export const CIRCLE_NAME_MIN = 2
export const CIRCLE_NAME_MAX = 32
export const CIRCLE_NEARBY_RADIUS_KM = 10
export const CIRCLE_DAILY_ENCOURAGE_CAP = 3
export const CIRCLE_PURPOSES: readonly CirclePurpose[] = ['friends', 'family', 'class']

export const ENCOURAGEMENT_PHRASES = [
  'keep_going',
  'barakallah',
  'missed_you_read',
  'see_at_iftar',
  'dua_for_you',
] as const
export type EncouragementPhrase = (typeof ENCOURAGEMENT_PHRASES)[number]

/**
 * Returns the Monday..Sunday Gregorian week containing localDate ('YYYY-MM-DD').
 */
export function getWeekBounds(localDate: string): { weekStart: string; weekEnd: string } {
  const d = parseLocalDate(localDate)
  const utcDay = new Date(Date.UTC(d.year, d.month - 1, d.day)).getUTCDay()
  // Map JS Sunday(0)..Saturday(6) -> Monday=0..Sunday=6
  const offsetFromMonday = (utcDay + 6) % 7
  const weekStart = formatLocalDate(addDaysToGregorian(d, -offsetFromMonday))
  const weekEnd = formatLocalDate(addDaysToGregorian(d, 6 - offsetFromMonday))
  return { weekStart, weekEnd }
}

export function computeCircleWeeklyGoal(dailyGoals: readonly number[]): number {
  let sum = 0
  for (const g of dailyGoals) {
    sum += Number.isFinite(g) && g > 0 ? g : 30
  }
  return sum * 5
}

export function isValidCircleName(name: string): boolean {
  const trimmed = name.trim()
  return trimmed.length >= CIRCLE_NAME_MIN && trimmed.length <= CIRCLE_NAME_MAX
}
