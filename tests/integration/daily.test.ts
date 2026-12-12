import { exports } from 'cloudflare:workers'
import { describe, expect, it } from 'vitest'
import { PRAYERS } from '@shared/checkin'
import type {
  ApiErrorBody,
  CheckinResponse,
  GuestAuthResponse,
  RestDayResponse,
  SessionResponse,
} from '@shared/types'
import { setupTestDb } from './setup'

async function createGuest(): Promise<GuestAuthResponse> {
  const res = await exports.default.fetch('http://localhost/api/v1/auth/guest', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ lang: 'en', tz: 'UTC' }),
  })
  return (await res.json()) as GuestAuthResponse
}

describe('Daily check-in, rest day, and XP write path', () => {
  it('saves prayers through the day and grants 10 XP once, on the fifth', async () => {
    await setupTestDb()
    const guest = await createGuest()
    const headers = {
      Authorization: `Bearer ${guest.token}`,
      'Content-Type': 'application/json',
    }
    const save = async (habits: string[]) => {
      const res = await exports.default.fetch('http://localhost/api/v1/checkin', {
        method: 'POST',
        headers,
        body: JSON.stringify({ habits }),
      })
      expect(res.status).toBe(200)
      return (await res.json()) as CheckinResponse
    }

    const morning = await save(['fajr', 'quran'])
    expect(morning).toEqual({ habits: ['fajr', 'quran'], complete: false, result: null })

    const noon = await save(['fajr', 'dhuhr', 'quran'])
    expect(noon.complete).toBe(false)
    expect(noon.result).toBeNull()

    const night = await save([...PRAYERS, 'quran'])
    expect(night.complete).toBe(true)
    expect(night.result?.xp).toBe(10)
    expect(night.result?.xpTotal).toBe(10)

    const again = await save(['quran'])
    expect(again.complete).toBe(true)
    expect(again.result).toBeNull()
  })

  it('saves a check-in that still holds the retired prayers_5 id', async () => {
    const db = await setupTestDb()
    const guest = await createGuest()
    await db
      .prepare(
        `INSERT INTO day_log (user_id, local_date, xp, league_xp, status, checkin)
         VALUES (?1, ?2, 0, 0, 'open', ?3)`,
      )
      // The guest's time zone is UTC.
      .bind(
        guest.user.id,
        new Date().toISOString().slice(0, 10),
        JSON.stringify(['prayers_5', 'quran']),
      )
      .run()

    const res = await exports.default.fetch('http://localhost/api/v1/checkin', {
      method: 'POST',
      headers: { Authorization: `Bearer ${guest.token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ habits: ['prayers_5', 'quran', 'fajr'] }),
    })
    expect(res.status).toBe(200)
    const body = (await res.json()) as CheckinResponse
    expect(body).toEqual({ habits: ['quran', 'fajr'], complete: false, result: null })
  })

  it('marks rest days and enforces the 5-per-month cap', async () => {
    const db = await setupTestDb()
    const guest = await createGuest()
    const headers = {
      Authorization: `Bearer ${guest.token}`,
      'Content-Type': 'application/json',
    }

    const rest = await exports.default.fetch('http://localhost/api/v1/streak/rest-day', {
      method: 'POST',
      headers,
    })
    expect(rest.status).toBe(200)
    const restBody = (await rest.json()) as RestDayResponse
    expect(restBody.status).toBe('rest')
    expect(restBody.restUsed).toBe(1)
    expect(restBody.restRemaining).toBe(4)

    // Same day again -> 409 already_rest
    const dup = await exports.default.fetch('http://localhost/api/v1/streak/rest-day', {
      method: 'POST',
      headers,
    })
    expect(dup.status).toBe(409)

    // Simulate 5 used rest days in current period on a fresh day
    const sessionRes = await exports.default.fetch('http://localhost/api/v1/session', {
      method: 'POST',
      headers,
      body: JSON.stringify({ tz: 'UTC' }),
    })
    const session = (await sessionRes.json()) as SessionResponse
    const hijriPeriod = `${String(session.dates.hijri.year).padStart(4, '0')}-${String(session.dates.hijri.month).padStart(2, '0')}`

    await db
      .prepare('UPDATE day_log SET status = ?1 WHERE user_id = ?2')
      .bind('open', guest.user.id)
      .run()
    await db
      .prepare('UPDATE user_stats SET rest_used = 5, rest_period = ?1 WHERE user_id = ?2')
      .bind(hijriPeriod, guest.user.id)
      .run()

    const maxed = await exports.default.fetch('http://localhost/api/v1/streak/rest-day', {
      method: 'POST',
      headers,
    })
    expect(maxed.status).toBe(409)
    const err = (await maxed.json()) as ApiErrorBody
    expect(err.error.code).toBe('no_rest_days_left')
  })

  it('settles missed day with freeze lazily on POST /session', async () => {
    const db = await setupTestDb()
    const guest = await createGuest()
    const headers = {
      Authorization: `Bearer ${guest.token}`,
      'Content-Type': 'application/json',
    }

    const sessionRes1 = await exports.default.fetch('http://localhost/api/v1/session', {
      method: 'POST',
      headers,
      body: JSON.stringify({ tz: 'UTC' }),
    })
    const s1 = (await sessionRes1.json()) as SessionResponse
    const today = new Date(`${s1.dates.localDate}T12:00:00Z`)
    const twoDaysAgo = new Date(today.getTime() - 2 * 86_400_000).toISOString().slice(0, 10)

    await db
      .prepare(
        'UPDATE user_stats SET streak_current = 4, streak_best = 4, streak_last_met = ?1, freezes = 1 WHERE user_id = ?2',
      )
      .bind(twoDaysAgo, guest.user.id)
      .run()

    const sessionRes2 = await exports.default.fetch('http://localhost/api/v1/session', {
      method: 'POST',
      headers,
      body: JSON.stringify({ tz: 'UTC' }),
    })
    expect(sessionRes2.status).toBe(200)
    const s2 = (await sessionRes2.json()) as SessionResponse
    expect(s2.streakEvent).toBe('freeze_used')
    expect(s2.stats.streakCurrent).toBe(4)
    expect(s2.stats.freezes).toBe(0)
  })

  it('overrides session Hijri date when ramadan_preview_day is set in demo mode', async () => {
    await setupTestDb()
    const guest = await createGuest()
    const headers = {
      Authorization: `Bearer ${guest.token}`,
      'Content-Type': 'application/json',
    }

    const putRes = await exports.default.fetch('http://localhost/api/v1/settings', {
      method: 'PUT',
      headers,
      body: JSON.stringify({ ramadan_preview_day: 5 }),
    })
    expect(putRes.status).toBe(200)

    const s1Res = await exports.default.fetch('http://localhost/api/v1/session', {
      method: 'POST',
      headers,
      body: JSON.stringify({ tz: 'UTC' }),
    })
    const s1 = (await s1Res.json()) as SessionResponse
    expect(s1.settings.ramadanPreviewDay).toBe(5)
    expect(s1.dates.hijri.month).toBe(9)
    expect(s1.dates.hijri.day).toBe(5)
    expect(s1.dates.hijri.isPreview).toBe(true)

    const clearRes = await exports.default.fetch('http://localhost/api/v1/settings', {
      method: 'PUT',
      headers,
      body: JSON.stringify({ ramadan_preview_day: null }),
    })
    expect(clearRes.status).toBe(200)

    const s2Res = await exports.default.fetch('http://localhost/api/v1/session', {
      method: 'POST',
      headers,
      body: JSON.stringify({ tz: 'UTC' }),
    })
    const s2 = (await s2Res.json()) as SessionResponse
    expect(s2.settings.ramadanPreviewDay).toBeNull()
  })
})
