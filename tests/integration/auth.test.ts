import { exports } from 'cloudflare:workers'
import { describe, expect, it } from 'vitest'
import type { ApiErrorBody, GuestAuthResponse, SessionResponse } from '@shared/types'
import { setupTestDb } from './setup'

describe('Accounts and sessions API', () => {
  it('requires authentication on protected routes (401)', async () => {
    await setupTestDb()

    const res = await exports.default.fetch('http://localhost/api/v1/session', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ tz: 'Africa/Addis_Ababa' }),
    })
    expect(res.status).toBe(401)
    const body = (await res.json()) as ApiErrorBody
    expect(body.error.code).toBe('unauthorized')
  })

  it('creates guest, opens session, updates profile/settings, logs out, and deletes account', async () => {
    const db = await setupTestDb()

    // 1. Guest create
    const guestRes = await exports.default.fetch('http://localhost/api/v1/auth/guest', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ lang: 'am', tz: 'Africa/Addis_Ababa' }),
    })
    expect(guestRes.status).toBe(201)
    const guest = (await guestRes.json()) as GuestAuthResponse
    expect(guest.token.length).toBeGreaterThan(30)
    expect(guest.user.lang).toBe('am')
    expect(guest.user.tz).toBe('Africa/Addis_Ababa')
    expect(guest.user.onboarded).toBe(false)
    expect(guest.user.displayName).toBe(guest.user.alias)

    const authHeaders = {
      Authorization: `Bearer ${guest.token}`,
      'Content-Type': 'application/json',
    }

    // 2. Session open
    const sessionRes = await exports.default.fetch('http://localhost/api/v1/session', {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({ tz: 'Africa/Addis_Ababa' }),
    })
    expect(sessionRes.status).toBe(200)
    const session = (await sessionRes.json()) as SessionResponse
    expect(session.user.id).toBe(guest.user.id)
    expect(session.settings.dailyGoal).toBe(30)
    expect(session.settings.showEthiopian).toBe(true)
    expect(session.stats.freezes).toBe(1)
    expect(session.flags.demo).toBe(true)

    // 3. Patch /me
    const patchRes = await exports.default.fetch('http://localhost/api/v1/me', {
      method: 'PATCH',
      headers: authHeaders,
      body: JSON.stringify({ name_mode: 'nickname', nickname: 'Bilal', onboarded: true }),
    })
    expect(patchRes.status).toBe(200)
    const patched = (await patchRes.json()) as { user: GuestAuthResponse['user'] }
    expect(patched.user.displayName).toBe('Bilal')
    expect(patched.user.onboarded).toBe(true)

    // Invalid nickname fails
    const badNickRes = await exports.default.fetch('http://localhost/api/v1/me', {
      method: 'PATCH',
      headers: authHeaders,
      body: JSON.stringify({ nickname: 'x' }),
    })
    expect(badNickRes.status).toBe(400)

    // 4. Put /settings (rounds coordinates to 2 decimals)
    const settingsRes = await exports.default.fetch('http://localhost/api/v1/settings', {
      method: 'PUT',
      headers: authHeaders,
      body: JSON.stringify({
        daily_goal: 50,
        appearance: 'dark',
        prayer_lat: 9.019283,
        prayer_lon: 38.752511,
      }),
    })
    expect(settingsRes.status).toBe(200)
    const settingsBody = (await settingsRes.json()) as { settings: SessionResponse['settings'] }
    expect(settingsBody.settings.dailyGoal).toBe(50)
    expect(settingsBody.settings.appearance).toBe('dark')
    expect(settingsBody.settings.prayerLat).toBe(9.02)
    expect(settingsBody.settings.prayerLon).toBe(38.75)

    // 5. Delete /me removes all rows
    const delRes = await exports.default.fetch('http://localhost/api/v1/me', {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${guest.token}` },
    })
    expect(delRes.status).toBe(204)

    const userCount = await db
      .prepare('SELECT COUNT(*) AS cnt FROM users WHERE id = ?1')
      .bind(guest.user.id)
      .first<{ cnt: number }>()
    const sessionCount = await db
      .prepare('SELECT COUNT(*) AS cnt FROM sessions WHERE user_id = ?1')
      .bind(guest.user.id)
      .first<{ cnt: number }>()
    expect(userCount?.cnt).toBe(0)
    expect(sessionCount?.cnt).toBe(0)

    // Deleted user's token is now 401
    const afterDelRes = await exports.default.fetch('http://localhost/api/v1/session', {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({ tz: 'UTC' }),
    })
    expect(afterDelRes.status).toBe(401)
  })

  it('invalidates token on POST /api/v1/auth/logout', async () => {
    await setupTestDb()

    const guestRes = await exports.default.fetch('http://localhost/api/v1/auth/guest', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ lang: 'en', tz: 'UTC' }),
    })
    const guest = (await guestRes.json()) as GuestAuthResponse

    const logoutRes = await exports.default.fetch('http://localhost/api/v1/auth/logout', {
      method: 'POST',
      headers: { Authorization: `Bearer ${guest.token}` },
    })
    expect(logoutRes.status).toBe(200)

    const sessionRes = await exports.default.fetch('http://localhost/api/v1/session', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${guest.token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ tz: 'UTC' }),
    })
    expect(sessionRes.status).toBe(401)
  })
})
