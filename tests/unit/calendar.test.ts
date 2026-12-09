import { describe, expect, it } from 'vitest'
import {
  computeCalendarDates,
  diffLocalDays,
  getEthiopianFromGregorian,
  getGregorianInTimeZone,
  getHijriFromGregorian,
} from '@shared/calendar'

describe('shared/calendar', () => {
  it('matches all Ethiopian calendar test vectors from 02-FEATURES.md', () => {
    expect(getEthiopianFromGregorian({ year: 2023, month: 9, day: 12 })).toEqual({
      year: 2016,
      month: 1,
      day: 1,
      monthKey: 'meskerem',
    })
    expect(getEthiopianFromGregorian({ year: 2023, month: 9, day: 11 })).toEqual({
      year: 2015,
      month: 13,
      day: 6,
      monthKey: 'pagume',
    })
    expect(getEthiopianFromGregorian({ year: 2024, month: 9, day: 11 })).toEqual({
      year: 2017,
      month: 1,
      day: 1,
      monthKey: 'meskerem',
    })
    expect(getEthiopianFromGregorian({ year: 2026, month: 9, day: 11 })).toEqual({
      year: 2019,
      month: 1,
      day: 1,
      monthKey: 'meskerem',
    })
    expect(getEthiopianFromGregorian({ year: 2027, month: 9, day: 12 })).toEqual({
      year: 2020,
      month: 1,
      day: 1,
      monthKey: 'meskerem',
    })
  })

  it('computes local Gregorian date from IANA time zone across midnight', () => {
    // 2026-12-09T22:00:00Z is 2026-12-09 in America/New_York (UTC-5) and 2026-12-10 in Africa/Addis_Ababa (UTC+3)
    const instant = new Date('2026-12-09T22:00:00Z')
    expect(getGregorianInTimeZone('America/New_York', instant)).toEqual({
      year: 2026,
      month: 12,
      day: 9,
    })
    expect(getGregorianInTimeZone('Africa/Addis_Ababa', instant)).toEqual({
      year: 2026,
      month: 12,
      day: 10,
    })
  })

  it('calculates Umm al-Qura Hijri dates and applies offsets', () => {
    const base = getHijriFromGregorian({ year: 2026, month: 12, day: 9 }, 0)
    expect(base.year).toBe(1448)
    expect(base.month).toBe(6)
    expect(base.monthKey).toBe('jumada_ii')

    const plusOne = getHijriFromGregorian({ year: 2026, month: 12, day: 9 }, 1)
    expect(plusOne.day === base.day + 1 || plusOne.month === base.month + 1).toBe(true)

    const ramadan = getHijriFromGregorian({ year: 2027, month: 2, day: 8 }, 0)
    expect(ramadan.year).toBe(1448)
    expect(ramadan.month).toBe(9)
    expect(ramadan.monthKey).toBe('ramadan')
  })

  it('applies Ramadan preview override only when demoMode is enabled', () => {
    const instant = new Date('2026-12-09T12:00:00Z')
    const preview = computeCalendarDates({
      tz: 'UTC',
      now: instant,
      ramadanPreviewDay: 5,
      demoMode: true,
    })
    expect(preview.localDate).toBe('2026-12-09')
    expect(preview.hijri).toEqual({
      year: 1448,
      month: 9,
      day: 5,
      monthKey: 'ramadan',
      isPreview: true,
    })

    const noDemo = computeCalendarDates({
      tz: 'UTC',
      now: instant,
      ramadanPreviewDay: 5,
      demoMode: false,
    })
    expect(noDemo.hijri.isPreview).toBe(false)
    expect(noDemo.hijri.month).toBe(6)
  })

  it('diffs local dates accurately', () => {
    expect(diffLocalDays('2026-12-10', '2026-12-09')).toBe(1)
    expect(diffLocalDays('2026-12-11', '2026-12-09')).toBe(2)
  })
})
