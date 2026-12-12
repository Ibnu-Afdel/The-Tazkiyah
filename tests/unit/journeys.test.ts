import { describe, expect, it } from 'vitest'
import { activeJourney, daysForBadge, upcomingJourney } from '@shared/journeys'

describe('journeys', () => {
  it('finds the journey running on a Hijri date', () => {
    expect(activeJourney({ year: 1448, month: 9, day: 5 })).toMatchObject({
      def: { id: 'ramadan30' },
      day: 5,
    })
    expect(activeJourney({ year: 1448, month: 8, day: 19 })).toBeNull()
    expect(activeJourney({ year: 1448, month: 8, day: 20 })?.def.id).toBe('shaban_prep')
    expect(activeJourney({ year: 1448, month: 12, day: 11 })).toBeNull()
  })

  it('previews a journey starting within two weeks', () => {
    expect(upcomingJourney({ year: 1448, month: 8, day: 10 })).toMatchObject({
      def: { id: 'shaban_prep' },
      startsInDays: 10,
    })
    expect(upcomingJourney({ year: 1448, month: 7, day: 3 })).toBeNull()
    expect(upcomingJourney({ year: 1448, month: 12, day: 25 })?.def.id).toBe('muharram10')
  })

  it('needs most days for the badge', () => {
    expect(daysForBadge(30)).toBe(24)
    expect(daysForBadge(10)).toBe(8)
  })
})
