import { exports } from 'cloudflare:workers'
import { describe, expect, it } from 'vitest'
import type {
  ApiErrorBody,
  GuestAuthResponse,
  RestDayResponse,
  SessionResponse,
  XpResult,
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
  it('grants 10 XP on check-in once per local day and rejects duplicates with 409', async () => {
    await setupTestDb()
    const guest = await createGuest()
    const headers = {
      Authorization: `Bearer ${guest.token}`,
      'Content-Type': 'application/json',
    }

    const first = await exports.default.fetch('http://localhost/api/v1/checkin', {
      method: 'POST',
      headers,
      body: JSON.stringify({ habits: ['prayers_5', 'quran'] }),
    })
    expect(first.status).toBe(200)
    const xpRes = (await first.json()) as XpResult
    expect(xpRes.xp).toBe(10)
    expect(xpRes.xpTotal).toBe(10)
    expect(xpRes.today.xp).toBe(10)

    const second = await exports.default.fetch('http://localhost/api/v1/checkin', {
      method: 'POST',
      headers,
      body: JSON.stringify({ habits: ['prayers_5'] }),
    })
    expect(second.status).toBe(409)
    const err = (await second.json()) as ApiErrorBody
    expect(err.error.code).toBe('already_checked_in')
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
})
