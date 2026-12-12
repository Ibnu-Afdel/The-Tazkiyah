import { exports } from 'cloudflare:workers'
import { describe, expect, it } from 'vitest'
import type { GuestAuthResponse, StatsHeatmapResponse } from '@shared/types'
import { setupTestDb } from './setup'

describe('Stats heatmap and badges API', () => {
  it('returns 91-day heatmap and badges for authenticated user', async () => {
    await setupTestDb()
    const authRes = await exports.default.fetch('http://localhost/api/v1/auth/guest', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ lang: 'en', tz: 'UTC' }),
    })
    const guest = (await authRes.json()) as GuestAuthResponse
    const headers = {
      Authorization: `Bearer ${guest.token}`,
      'Content-Type': 'application/json',
    }

    await exports.default.fetch('http://localhost/api/v1/hifz/114', { method: 'POST', headers })
    await exports.default.fetch('http://localhost/api/v1/checkin', {
      method: 'POST',
      headers,
      body: JSON.stringify({ habits: ['fajr', 'dhuhr', 'asr', 'maghrib', 'isha'] }),
    })

    const res = await exports.default.fetch('http://localhost/api/v1/stats/heatmap?weeks=13', {
      headers,
    })
    expect(res.status).toBe(200)
    const body = (await res.json()) as StatsHeatmapResponse
    expect(body.days).toHaveLength(91)
    expect(body.days[90]?.xp).toBe(10)
    expect(body.badges.find((b) => b.id === 'hifz_1')?.earned).toBe(true)
    expect(body.badges.find((b) => b.id === 'first_lesson')?.earned).toBe(false)
  })
})
