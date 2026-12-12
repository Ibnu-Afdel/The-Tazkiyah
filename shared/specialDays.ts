import { HIJRI_MONTH_KEYS } from './calendar'

export type SpecialDayKey =
  | 'new_year'
  | 'ashura'
  | 'white_days'
  | 'ramadan_start'
  | 'last_ten_nights'
  | 'eid_fitr'
  | 'arafah'
  | 'eid_adha'
  | 'tashriq'

export interface SpecialDayItem {
  key: SpecialDayKey
  hijriYear: number
  hijriMonth: number
  hijriDay: number
  monthKey: string
  approxDaysAway: number
}

export interface SeasonalNotice {
  kind: 'ramadan_hub' | 'ramadan_countdown' | 'eid_fitr_countdown' | 'eid_adha_countdown'
  daysRemaining?: number
  ramadanDay?: number
  window?: number
}

const FIXED_ANNUAL_DAYS: ReadonlyArray<{
  key: SpecialDayKey
  month: number
  day: number
}> = [
  { key: 'new_year', month: 1, day: 1 },
  { key: 'ashura', month: 1, day: 10 },
  { key: 'ramadan_start', month: 9, day: 1 },
  { key: 'last_ten_nights', month: 9, day: 21 },
  { key: 'eid_fitr', month: 10, day: 1 },
  { key: 'arafah', month: 12, day: 9 },
  { key: 'eid_adha', month: 12, day: 10 },
  { key: 'tashriq', month: 12, day: 11 },
]

function approxHijriDayIndex(year: number, month: number, day: number): number {
  return Math.round(year * 354.367 + (month - 1) * 29.53 + day)
}

export function getUpcomingSpecialDays(
  hijriYear: number,
  hijriMonth: number,
  hijriDay: number,
): SpecialDayItem[] {
  const todayIdx = approxHijriDayIndex(hijriYear, hijriMonth, hijriDay)
  const items: SpecialDayItem[] = []

  for (const def of FIXED_ANNUAL_DAYS) {
    let targetYear = hijriYear
    if (def.month < hijriMonth || (def.month === hijriMonth && def.day < hijriDay)) {
      targetYear = hijriYear + 1
    }
    const targetIdx = approxHijriDayIndex(targetYear, def.month, def.day)
    items.push({
      key: def.key,
      hijriYear: targetYear,
      hijriMonth: def.month,
      hijriDay: def.day,
      monthKey: HIJRI_MONTH_KEYS[def.month - 1] ?? 'muharram',
      approxDaysAway: Math.max(0, targetIdx - todayIdx),
    })
  }

  // Next White Days (13th of current month if day <= 15, else 13th of next month)
  let whiteMonth = hijriMonth
  let whiteYear = hijriYear
  let whiteDay = 13
  if (hijriDay >= 13 && hijriDay <= 15) {
    whiteDay = hijriDay
  } else if (hijriDay > 15) {
    whiteMonth = (hijriMonth % 12) + 1
    if (whiteMonth === 1) whiteYear += 1
  }
  const whiteIdx = approxHijriDayIndex(whiteYear, whiteMonth, whiteDay)
  items.push({
    key: 'white_days',
    hijriYear: whiteYear,
    hijriMonth: whiteMonth,
    hijriDay: 13,
    monthKey: HIJRI_MONTH_KEYS[whiteMonth - 1] ?? 'muharram',
    approxDaysAway: Math.max(0, whiteIdx - todayIdx),
  })

  items.sort((a, b) => a.approxDaysAway - b.approxDaysAway)
  return items
}

/** Average Hijri month length, for countdowns that cross a month whose length is not known yet. */
const AVG_MONTH_DAYS = 29.53

/**
 * The seasonal card on Today: the Ramadan countdown from Rajab (D-020), the
 * Ramadan hub (with the Eid al-Fitr countdown in its last ten days), and the
 * Eid al-Adha countdown from the last ten days of Dhul Qa'dah. `window` is the
 * span the countdown runs over, for its progress bar.
 */
export function getSeasonalNotice(hijriMonth: number, hijriDay: number): SeasonalNotice | null {
  if (hijriMonth === 9) {
    return hijriDay >= 20
      ? { kind: 'ramadan_hub', ramadanDay: hijriDay, daysRemaining: Math.max(1, 30 - hijriDay) }
      : { kind: 'ramadan_hub', ramadanDay: hijriDay }
  }
  if (hijriMonth === 7 || hijriMonth === 8) {
    const daysRemaining =
      hijriMonth === 8 ? Math.max(1, 30 - hijriDay) : Math.round(30 - hijriDay + AVG_MONTH_DAYS)
    return { kind: 'ramadan_countdown', daysRemaining, window: 59 }
  }
  if (hijriMonth === 11 && hijriDay >= 21) {
    return { kind: 'eid_adha_countdown', daysRemaining: 30 - hijriDay + 10, window: 19 }
  }
  if (hijriMonth === 12 && hijriDay >= 1 && hijriDay <= 9) {
    return { kind: 'eid_adha_countdown', daysRemaining: Math.max(1, 10 - hijriDay), window: 19 }
  }
  return null
}

/** Months whose new moon decides a season: Ramadan, Shawwal (Eid al-Fitr), Dhul Hijjah. */
const WATCHED_NEXT_MONTHS: Readonly<Record<number, number>> = { 8: 9, 9: 10, 11: 12 }

/** On the 29th and 30th before Ramadan, Eid al-Fitr and Dhul Hijjah: the month whose moon may be seen tonight. */
export function moonWatchMonth(hijriMonth: number, hijriDay: number): number | null {
  if (hijriDay < 29) return null
  return WATCHED_NEXT_MONTHS[hijriMonth] ?? null
}
