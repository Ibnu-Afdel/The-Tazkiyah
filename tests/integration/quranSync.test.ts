import { exports } from 'cloudflare:workers'
import { describe, expect, it } from 'vitest'
import type { GuestAuthResponse, QuranSyncStatus } from '@shared/types'
import { setupTestDb } from './setup'

async function createHeaders(): Promise<Record<string, string>> {
  const res = await exports.default.fetch('http://localhost/api/v1/auth/guest', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ lang: 'en', tz: 'UTC' }),
  })
  const guest = (await res.json()) as GuestAuthResponse
  return { Authorization: `Bearer ${guest.token}`, 'Content-Type': 'application/json' }
}

describe('Quran.com sync API', () => {
  it('reports an unlinked status and never syncs without a link', async () => {
    await setupTestDb()
    const headers = await createHeaders()

    const status = await exports.default.fetch('http://localhost/api/v1/quran/status', { headers })
    expect(status.status).toBe(200)
    expect((await status.json()) as QuranSyncStatus).toEqual({
      linked: false,
      lastSyncAt: null,
      streakDays: null,
    })

    const ok = await exports.default.fetch('http://localhost/api/v1/quran/activity', {
      method: 'POST',
      headers,
      body: JSON.stringify({ surah: 112, from: 1, to: 4, seconds: 40 }),
    })
    expect(ok.status).toBe(200)
    expect(await ok.json()).toEqual({ synced: false })

    const bad = await exports.default.fetch('http://localhost/api/v1/quran/activity', {
      method: 'POST',
      headers,
      body: JSON.stringify({ surah: 112, from: 1, to: 9, seconds: 40 }),
    })
    expect(bad.status).toBe(400)
  })

  it('requires sign-in', async () => {
    await setupTestDb()
    const res = await exports.default.fetch('http://localhost/api/v1/quran/status')
    expect(res.status).toBe(401)
  })
})
