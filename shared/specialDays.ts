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

export function getSeasonalNotice(hijriMonth: number, hijriDay: number): SeasonalNotice | null {
  if (hijriMonth === 9) {
    return {
      kind: 'ramadan_hub',
      ramadanDay: hijriDay,
    }
  }

  if (hijriMonth === 8) {
    // Sha'ban: last ~30 days before Ramadan
    const daysRemaining = Math.max(1, 30 - hijriDay)
    return {
      kind: 'ramadan_countdown',
      daysRemaining,
    }
  }

  if (hijriMonth === 12 && hijriDay >= 1 && hijriDay <= 9) {
    return {
      kind: 'eid_adha_countdown',
      daysRemaining: Math.max(1, 10 - hijriDay),
    }
  }

  return null
}
