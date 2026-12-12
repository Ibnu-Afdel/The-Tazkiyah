import { exports } from 'cloudflare:workers'
import { describe, expect, it } from 'vitest'
import type { GuestAuthResponse, JourneyStateResponse, StatsHeatmapResponse } from '@shared/types'
import { setupTestDb } from './setup'

const BASE = 'http://localhost/api/v1'

async function createHeaders(): Promise<Record<string, string>> {
  const res = await exports.default.fetch(`${BASE}/auth/guest`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ lang: 'en', tz: 'UTC' }),
  })
  const guest = (await res.json()) as GuestAuthResponse
  return { Authorization: `Bearer ${guest.token}`, 'Content-Type': 'application/json' }
}

async function tick(headers: Record<string, string>, day: number, done = true) {
  return exports.default.fetch(`${BASE}/journeys/ramadan30/days/${day}`, {
    method: 'PUT',
    headers,
    body: JSON.stringify({ done }),
  })
}

describe('Journeys API', () => {
  it('runs the Ramadan journey in Ramadan preview and earns its badge', async () => {
    await setupTestDb()
    const headers = await createHeaders()
    await exports.default.fetch(`${BASE}/settings`, {
      method: 'PUT',
      headers,
      body: JSON.stringify({ ramadan_preview_day: 30 }),
    })

    const state = (await (
      await exports.default.fetch(`${BASE}/journeys`, { headers })
    ).json()) as JourneyStateResponse
    expect(state.active).toMatchObject({ id: 'ramadan30', day: 30, days: 30, doneDays: [] })

    for (let d = 1; d <= 24; d++) expect((await tick(headers, d)).status).toBe(200)
    const undo = (await (await tick(headers, 24, false)).json()) as JourneyStateResponse
    expect(undo.active?.doneDays).toHaveLength(23)
    await tick(headers, 24)

    const stats = (await (
      await exports.default.fetch(`${BASE}/stats/heatmap`, { headers })
    ).json()) as StatsHeatmapResponse
    expect(stats.badges.find((b) => b.id === 'journey_ramadan30')?.earned).toBe(true)
    expect(stats.badges.find((b) => b.id === 'journey_muharram10')?.earned).toBe(false)
  })

  it('refuses days that have not come and journeys that are not running', async () => {
    await setupTestDb()
    const headers = await createHeaders()
    await exports.default.fetch(`${BASE}/settings`, {
      method: 'PUT',
      headers,
      body: JSON.stringify({ ramadan_preview_day: 5 }),
    })
    expect((await tick(headers, 6)).status).toBe(400)
    const other = await exports.default.fetch(`${BASE}/journeys/muharram10/days/1`, {
      method: 'PUT',
      headers,
      body: JSON.stringify({ done: true }),
    })
    expect(other.status).toBe(409)
  })
})
