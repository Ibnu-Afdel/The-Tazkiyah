import { exports } from 'cloudflare:workers'
import { describe, expect, it } from 'vitest'
import type { GuestAuthResponse, HifzPlanItem, HifzPlanResponse } from '@shared/types'
import { setupTestDb } from './setup'

async function createHeaders(): Promise<Record<string, string>> {
  const res = await exports.default.fetch('http://localhost/api/v1/auth/guest', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ lang: 'en', tz: 'UTC' }),
  })
  const guest = (await res.json()) as GuestAuthResponse
  return {
    Authorization: `Bearer ${guest.token}`,
    'Content-Type': 'application/json',
  }
}

describe('Hifz memorisation plan API', () => {
  it('adds surahs idempotently, schedules SM-2 reviews, awards 0 XP, and deletes cleanly', async () => {
    const db = await setupTestDb()
    const headers = await createHeaders()

    // Add Surah 114 twice (idempotent)
    const add1 = await exports.default.fetch('http://localhost/api/v1/hifz/114', {
      method: 'POST',
      headers,
    })
    expect(add1.status).toBe(200)
    const add2 = await exports.default.fetch('http://localhost/api/v1/hifz/114', {
      method: 'POST',
      headers,
    })
    expect(add2.status).toBe(200)

    const plan1 = (await (
      await exports.default.fetch('http://localhost/api/v1/hifz', { headers })
    ).json()) as HifzPlanResponse
    expect(plan1.items).toHaveLength(1)
    expect(plan1.dueCount).toBe(1)

    // Review good -> interval 1d, no longer due today
    const rev = await exports.default.fetch('http://localhost/api/v1/hifz/114/review', {
      method: 'POST',
      headers,
      body: JSON.stringify({ grade: 'good' }),
    })
    expect(rev.status).toBe(200)
    const revBody = (await rev.json()) as { item: HifzPlanItem }
    expect(revBody.item.intervalDays).toBe(1)
    expect(revBody.item.due).toBe(false)

    // No XP awarded for Hifz
    const stats = await db.prepare('SELECT xp_total FROM user_stats LIMIT 1').first<{
      xp_total: number
    }>()
    expect(stats?.xp_total).toBe(0)

    // Delete returns 204
    const del = await exports.default.fetch('http://localhost/api/v1/hifz/114', {
      method: 'DELETE',
      headers,
    })
    expect(del.status).toBe(204)

    const planAfter = (await (
      await exports.default.fetch('http://localhost/api/v1/hifz', { headers })
    ).json()) as HifzPlanResponse
    expect(planAfter.items).toHaveLength(0)
  })
})
