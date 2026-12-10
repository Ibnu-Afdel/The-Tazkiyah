import { CalculationMethod, Coordinates, Madhab, PrayerTimes } from 'adhan'
import { addDaysToGregorian, formatLocalDate, parseLocalDate } from './calendar'
import type { AsrMethod, PrayerMethod } from './types'

export type PrayerName = 'fajr' | 'dhuhr' | 'asr' | 'maghrib' | 'isha'

export interface ComputedPrayerTimes {
  fajr: Date
  sunrise: Date
  dhuhr: Date
  asr: Date
  maghrib: Date
  isha: Date
}

export interface NextPrayerInfo {
  name: PrayerName
  time: Date
  remainingMs: number
}

export function getCalculationParams(method: PrayerMethod, asrMethod: AsrMethod) {
  const params = (() => {
    switch (method) {
      case 'UQ':
        return CalculationMethod.UmmAlQura()
      case 'EGY':
        return CalculationMethod.Egyptian()
      case 'KHI':
        return CalculationMethod.Karachi()
      case 'ISNA':
        return CalculationMethod.NorthAmerica()
      case 'MWL':
      default:
        return CalculationMethod.MuslimWorldLeague()
    }
  })()

  params.madhab = asrMethod === 'hanafi' ? Madhab.Hanafi : Madhab.Shafi
  return params
}

export function computePrayerTimes(options: {
  lat: number
  lon: number
  localDate: string
  method: PrayerMethod
  asrMethod: AsrMethod
}): ComputedPrayerTimes {
  const { year, month, day } = parseLocalDate(options.localDate)
  // Construct local calendar Date so adhan uses exact Y/M/D regardless of runtime timezone
  const calDate = new Date(year, month - 1, day, 12, 0, 0)
  const coords = new Coordinates(options.lat, options.lon)
  const params = getCalculationParams(options.method, options.asrMethod)
  const pt = new PrayerTimes(coords, calDate, params)

  return {
    fajr: pt.fajr,
    sunrise: pt.sunrise,
    dhuhr: pt.dhuhr,
    asr: pt.asr,
    maghrib: pt.maghrib,
    isha: pt.isha,
  }
}

export function getNextPrayer(
  options: {
    lat: number
    lon: number
    localDate: string
    method: PrayerMethod
    asrMethod: AsrMethod
  },
  now: Date = new Date(),
): NextPrayerInfo {
  const todayTimes = computePrayerTimes(options)
  const order: PrayerName[] = ['fajr', 'dhuhr', 'asr', 'maghrib', 'isha']
  const nowMs = now.getTime()

  for (const name of order) {
    const time = todayTimes[name]
    if (time.getTime() > nowMs) {
      return {
        name,
        time,
        remainingMs: time.getTime() - nowMs,
      }
    }
  }

  const nextDay = formatLocalDate(addDaysToGregorian(parseLocalDate(options.localDate), 1))
  const tomorrowTimes = computePrayerTimes({ ...options, localDate: nextDay })
  return {
    name: 'fajr',
    time: tomorrowTimes.fajr,
    remainingMs: Math.max(0, tomorrowTimes.fajr.getTime() - nowMs),
  }
}

export function formatPrayerClock(date: Date, tz: string, hour12 = false): string {
  try {
    return new Intl.DateTimeFormat('en-GB', {
      timeZone: tz,
      hour: '2-digit',
      minute: '2-digit',
      hour12,
    }).format(date)
  } catch {
    return new Intl.DateTimeFormat('en-GB', {
      timeZone: 'UTC',
      hour: '2-digit',
      minute: '2-digit',
      hour12,
    }).format(date)
  }
}

export function formatCountdown(remainingMs: number): { hours: number; minutes: number } {
  const totalMinutes = Math.max(0, Math.ceil(remainingMs / 60_000))
  return {
    hours: Math.floor(totalMinutes / 60),
    minutes: totalMinutes % 60,
  }
}

export function roundCoord2(value: number): number {
  return Math.round(value * 100) / 100
}

export const KAABA_COORDS = { lat: 21.4225, lon: 39.8262 } as const

/**
 * Computes the great-circle initial bearing (0..360° clockwise from true North)
 * from (lat, lon) to the Kaaba (21.4225, 39.8262).
 */
export function computeQiblaBearing(lat: number, lon: number): number {
  const toRad = Math.PI / 180
  const phi1 = lat * toRad
  const phi2 = KAABA_COORDS.lat * toRad
  const dLambda = (KAABA_COORDS.lon - lon) * toRad

  const y = Math.sin(dLambda) * Math.cos(phi2)
  const x = Math.cos(phi1) * Math.sin(phi2) - Math.sin(phi1) * Math.cos(phi2) * Math.cos(dLambda)
  const theta = (Math.atan2(y, x) * 180) / Math.PI
  return (theta + 360) % 360
}
