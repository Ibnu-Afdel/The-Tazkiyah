import { describe, expect, it } from 'vitest'
import { getSeasonalNotice, getUpcomingSpecialDays } from '@shared/specialDays'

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

  it('returns seasonal notices for Shaban, Ramadan, and Dhul Hijjah', () => {
    expect(getSeasonalNotice(8, 15)).toEqual({
      kind: 'ramadan_countdown',
      daysRemaining: 15,
    })
    expect(getSeasonalNotice(9, 5)).toEqual({
      kind: 'ramadan_hub',
      ramadanDay: 5,
    })
    expect(getSeasonalNotice(12, 5)).toEqual({
      kind: 'eid_adha_countdown',
      daysRemaining: 5,
    })
    expect(getSeasonalNotice(6, 5)).toBeNull()
  })
})
