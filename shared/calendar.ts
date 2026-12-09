import type { CalendarDates } from './types'

export const HIJRI_MONTH_KEYS = [
  'muharram',
  'safar',
  'rabi_i',
  'rabi_ii',
  'jumada_i',
  'jumada_ii',
  'rajab',
  'shaban',
  'ramadan',
  'shawwal',
  'dhul_qadah',
  'dhul_hijjah',
] as const

export const ETHIOPIAN_MONTH_KEYS = [
  'meskerem',
  'tikimt',
  'hidar',
  'tahsas',
  'tir',
  'yekatit',
  'megabit',
  'miyazia',
  'ginbot',
  'sene',
  'hamle',
  'nehase',
  'pagume',
] as const

export const RAMADAN_PREVIEW_HIJRI_YEAR = 1448
export const RAMADAN_PREVIEW_HIJRI_MONTH = 9

export interface GregorianDate {
  year: number
  month: number
  day: number
}

export interface HijriDate {
  year: number
  month: number
  day: number
  monthKey: string
  isPreview: boolean
}

export interface EthiopianDate {
  year: number
  month: number
  day: number
  monthKey: string
}

const MS_PER_DAY = 86_400_000

export function formatLocalDate(d: GregorianDate): string {
  const y = String(d.year).padStart(4, '0')
  const m = String(d.month).padStart(2, '0')
  const day = String(d.day).padStart(2, '0')
  return `${y}-${m}-${day}`
}

export function parseLocalDate(localDate: string): GregorianDate {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(localDate)
  if (!match) {
    throw new Error(`Invalid localDate: ${localDate}`)
  }
  return {
    year: Number(match[1]),
    month: Number(match[2]),
    day: Number(match[3]),
  }
}

export function addDaysToGregorian(d: GregorianDate, offsetDays: number): GregorianDate {
  const utc = new Date(Date.UTC(d.year, d.month - 1, d.day + offsetDays, 12, 0, 0))
  return {
    year: utc.getUTCFullYear(),
    month: utc.getUTCMonth() + 1,
    day: utc.getUTCDate(),
  }
}

export function diffLocalDays(laterDate: string, earlierDate: string): number {
  const a = parseLocalDate(laterDate)
  const b = parseLocalDate(earlierDate)
  const msA = Date.UTC(a.year, a.month - 1, a.day)
  const msB = Date.UTC(b.year, b.month - 1, b.day)
  return Math.round((msA - msB) / MS_PER_DAY)
}

export function getGregorianInTimeZone(tz: string, now: Date = new Date()): GregorianDate {
  let formatter: Intl.DateTimeFormat
  try {
    formatter = new Intl.DateTimeFormat('en-CA', {
      timeZone: tz,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    })
  } catch {
    formatter = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'UTC',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    })
  }

  const parts = formatter.formatToParts(now)
  const year = Number(parts.find((p) => p.type === 'year')?.value)
  const month = Number(parts.find((p) => p.type === 'month')?.value)
  const day = Number(parts.find((p) => p.type === 'day')?.value)
  return { year, month, day }
}

const umalquraFormatter = new Intl.DateTimeFormat('en-u-ca-islamic-umalqura-nu-latn', {
  timeZone: 'UTC',
  year: 'numeric',
  month: 'numeric',
  day: 'numeric',
})

export function hijriMonthKey(month: number): string {
  return HIJRI_MONTH_KEYS[month - 1] ?? 'muharram'
}

export function hijriPeriodKey(year: number, month: number): string {
  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}`
}

export function getHijriFromGregorian(
  gregorian: GregorianDate,
  offsetDays = 0,
): Omit<HijriDate, 'isPreview'> {
  const shifted = addDaysToGregorian(gregorian, offsetDays)
  const utcNoon = new Date(Date.UTC(shifted.year, shifted.month - 1, shifted.day, 12, 0, 0))
  const parts = umalquraFormatter.formatToParts(utcNoon)

  const year = Number(parts.find((p) => p.type === 'year')?.value)
  const month = Number(parts.find((p) => p.type === 'month')?.value)
  const day = Number(parts.find((p) => p.type === 'day')?.value)

  if (!Number.isFinite(year) || !Number.isFinite(month) || !Number.isFinite(day)) {
    throw new Error('Umm al-Qura calendar formatting failed')
  }

  return {
    year,
    month,
    day,
    monthKey: hijriMonthKey(month),
  }
}

function isGregorianLeapYear(year: number): boolean {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0
}

function ethiopianNewYearGregorianDay(gregorianYear: number): number {
  return isGregorianLeapYear(gregorianYear + 1) ? 12 : 11
}

export function getEthiopianFromGregorian(gregorian: GregorianDate): EthiopianDate {
  const nyDayThisYear = ethiopianNewYearGregorianDay(gregorian.year)
  const currentUtc = Date.UTC(gregorian.year, gregorian.month - 1, gregorian.day)
  const nyThisYearUtc = Date.UTC(gregorian.year, 8, nyDayThisYear)

  let ethYear: number
  let nyUtc: number

  if (currentUtc >= nyThisYearUtc) {
    ethYear = gregorian.year - 7
    nyUtc = nyThisYearUtc
  } else {
    ethYear = gregorian.year - 8
    const nyDayPrevYear = ethiopianNewYearGregorianDay(gregorian.year - 1)
    nyUtc = Date.UTC(gregorian.year - 1, 8, nyDayPrevYear)
  }

  const daysSinceNewYear = Math.round((currentUtc - nyUtc) / MS_PER_DAY)
  const month = Math.floor(daysSinceNewYear / 30) + 1
  const day = (daysSinceNewYear % 30) + 1

  return {
    year: ethYear,
    month,
    day,
    monthKey: ETHIOPIAN_MONTH_KEYS[month - 1] ?? 'meskerem',
  }
}

export interface CalendarOptions {
  tz: string
  now?: Date
  serverHijriOffsetDays?: number
  userHijriAdjust?: number
  ramadanPreviewDay?: number | null
  demoMode?: boolean
}

export function computeCalendarDates(options: CalendarOptions): CalendarDates {
  const gregorian = getGregorianInTimeZone(options.tz, options.now)
  const localDate = formatLocalDate(gregorian)
  const ethiopian = getEthiopianFromGregorian(gregorian)

  const previewDay = options.demoMode ? options.ramadanPreviewDay : null
  if (previewDay && previewDay >= 1 && previewDay <= 30) {
    return {
      localDate,
      gregorian,
      hijri: {
        year: RAMADAN_PREVIEW_HIJRI_YEAR,
        month: RAMADAN_PREVIEW_HIJRI_MONTH,
        day: previewDay,
        monthKey: 'ramadan',
        isPreview: true,
      },
      ethiopian,
    }
  }

  const totalOffset = (options.serverHijriOffsetDays ?? 0) + (options.userHijriAdjust ?? 0)
  const hijriBase = getHijriFromGregorian(gregorian, totalOffset)

  return {
    localDate,
    gregorian,
    hijri: {
      ...hijriBase,
      isPreview: false,
    },
    ethiopian,
  }
}
