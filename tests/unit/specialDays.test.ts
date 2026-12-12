import { describe, expect, it } from 'vitest'
import { getSeasonalNotice, getUpcomingSpecialDays, moonWatchMonth } from '@shared/specialDays'

describe('shared/specialDays', () => {
  it('lists upcoming Hijri special days in chronological order', () => {
    const inJumadaII = getUpcomingSpecialDays(1448, 6, 1)
    expect(inJumadaII[0]?.key).toBe('white_days')
    expect(inJumadaII[0]?.hijriMonth).toBe(6)
    expect(inJumadaII.some((d) => d.key === 'ramadan_start')).toBe(true)
    expect(inJumadaII.some((d) => d.key === 'arafah')).toBe(true)

    for (let i = 1; i < inJumadaII.length; i++) {
      expect(inJumadaII[i]!.approxDaysAway).toBeGreaterThanOrEqual(
        inJumadaII[i - 1]!.approxDaysAway,
      )
    }
  })

  it('returns seasonal notices from Rajab to Eid', () => {
    expect(getSeasonalNotice(7, 3)).toEqual({
      kind: 'ramadan_countdown',
      daysRemaining: 57,
      window: 59,
    })
    expect(getSeasonalNotice(8, 15)).toEqual({
      kind: 'ramadan_countdown',
      daysRemaining: 15,
      window: 59,
    })
    expect(getSeasonalNotice(9, 5)).toEqual({ kind: 'ramadan_hub', ramadanDay: 5 })
    expect(getSeasonalNotice(9, 25)).toEqual({
      kind: 'ramadan_hub',
      ramadanDay: 25,
      daysRemaining: 5,
    })
    expect(getSeasonalNotice(11, 25)).toEqual({
      kind: 'eid_adha_countdown',
      daysRemaining: 15,
      window: 19,
    })
    expect(getSeasonalNotice(12, 5)).toEqual({
      kind: 'eid_adha_countdown',
      daysRemaining: 5,
      window: 19,
    })
    expect(getSeasonalNotice(6, 5)).toBeNull()
  })

  it('watches the moon on the 29th before Ramadan, Shawwal and Dhul Hijjah', () => {
    expect(moonWatchMonth(8, 29)).toBe(9)
    expect(moonWatchMonth(9, 30)).toBe(10)
    expect(moonWatchMonth(11, 29)).toBe(12)
    expect(moonWatchMonth(8, 28)).toBeNull()
    expect(moonWatchMonth(5, 29)).toBeNull()
  })
})
