import { exports } from 'cloudflare:workers'
import { describe, expect, it } from 'vitest'
import { computeCalendarDates, getHijriFromGregorian } from '@shared/calendar'
import type { GuestAuthResponse, SessionResponse } from '@shared/types'
import { setupTestDb } from './setup'

describe('Calendar inside Workers runtime', () => {
  it('supports Intl islamic-umalqura in workerd', () => {
    const dec = getHijriFromGregorian({ year: 2026, month: 12, day: 9 })
    expect(dec.year).toBe(1448)
    expect(dec.month).toBe(6)
    expect(dec.monthKey).toBe('jumada_ii')

    const ramadan = getHijriFromGregorian({ year: 2027, month: 2, day: 8 })
    expect(ramadan.year).toBe(1448)
    expect(ramadan.month).toBe(9)
    expect(ramadan.monthKey).toBe('ramadan')

    const dates = computeCalendarDates({
      tz: 'Africa/Addis_Ababa',
      now: new Date('2026-12-09T12:00:00Z'),
    })
    expect(dates.ethiopian.year).toBe(2019)
  })

  it('returns computed Hijri and Ethiopian dates from POST /api/v1/session', async () => {
    await setupTestDb()

    const guestRes = await exports.default.fetch('http://localhost/api/v1/auth/guest', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ lang: 'en', tz: 'Africa/Addis_Ababa' }),
    })
    const guest = (await guestRes.json()) as GuestAuthResponse

    const sessionRes = await exports.default.fetch('http://localhost/api/v1/session', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${guest.token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ tz: 'Africa/Addis_Ababa' }),
    })
    expect(sessionRes.status).toBe(200)
    const session = (await sessionRes.json()) as SessionResponse
    expect(session.dates.hijri.year).toBeGreaterThanOrEqual(1448)
    expect(session.dates.ethiopian.year).toBeGreaterThanOrEqual(2019)
    expect(session.dates.hijri.isPreview).toBe(false)
  })
})
