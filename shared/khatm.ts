import type { KhatmSummary } from './types'

export const TOTAL_MUSHAF_PAGES = 604
export const DEFAULT_KHATM_TARGET_DAY = 29

export function clampKhatmTargetDay(day: number): number {
  const rounded = Math.round(day)
  return Math.max(1, Math.min(30, rounded))
}

export function clampPagesRead(pages: number): number {
  const rounded = Math.round(pages)
  return Math.max(0, Math.min(TOTAL_MUSHAF_PAGES, rounded))
}

/**
 * Pure calculation for Ramadan Quran Khatm progress (604-page Madani mushaf).
 */
export function calculateKhatmProgress(params: {
  targetDay: number
  pagesRead: number
  currentRamadanDay: number
}): KhatmSummary {
  const targetDay = clampKhatmTargetDay(params.targetDay)
  const pagesRead = clampPagesRead(params.pagesRead)
  const effectiveDay = Math.max(0, Math.min(30, Math.round(params.currentRamadanDay)))

  const pagesPerDay = Math.ceil(TOTAL_MUSHAF_PAGES / targetDay)
  const expectedBeforeToday =
    effectiveDay <= 1
      ? 0
      : effectiveDay > targetDay
        ? TOTAL_MUSHAF_PAGES
        : Math.min(
            TOTAL_MUSHAF_PAGES,
            Math.ceil((TOTAL_MUSHAF_PAGES * (effectiveDay - 1)) / targetDay),
          )

  const behindBy = Math.max(0, expectedBeforeToday - pagesRead)
  const remainingPages = TOTAL_MUSHAF_PAGES - pagesRead
  const activeDay = Math.max(1, effectiveDay)
  const daysLeft = Math.max(1, targetDay - activeDay + 1)
  const pagesToday =
    remainingPages <= 0 ? 0 : Math.min(remainingPages, Math.ceil(remainingPages / daysLeft))

  return {
    targetDay,
    pagesRead,
    pagesPerDay,
    pagesToday,
    behindBy,
  }
}
