import { exports } from 'cloudflare:workers'
import { describe, expect, it } from 'vitest'
import type {
  ApiErrorBody,
  GuestAuthResponse,
  KhatmSummary,
  RamadanHubResponse,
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

describe('Ramadan hub API', () => {
  it('loads Ramadan hub data, enforces day <= today limit, and syncs qada from excused/missed days', async () => {
    await setupTestDb()
    const guest = await createGuest()
    const headers = {
      Authorization: `Bearer ${guest.token}`,
      'Content-Type': 'application/json',
    }

    // Enable Ramadan Day 5 preview
    await exports.default.fetch('http://localhost/api/v1/settings', {
      method: 'PUT',
      headers,
      body: JSON.stringify({ ramadan_preview_day: 5 }),
    })

    const initialRes = await exports.default.fetch('http://localhost/api/v1/ramadan', { headers })
    expect(initialRes.status).toBe(200)
    const initial = (await initialRes.json()) as RamadanHubResponse
    expect(initial.isRamadan).toBe(true)
    expect(initial.day).toBe(5)
    expect(initial.maxLogDay).toBe(5)
    expect(initial.days).toHaveLength(30)
    expect(initial.khatm.targetDay).toBe(29)

    // Future day 6 rejected
    const futureRes = await exports.default.fetch('http://localhost/api/v1/ramadan/day/6', {
      method: 'PUT',
      headers,
      body: JSON.stringify({ status: 'fasted' }),
    })
    expect(futureRes.status).toBe(400)
    const futureErr = (await futureRes.json()) as ApiErrorBody
    expect(futureErr.error.code).toBe('day_in_future')

    // Log day 3 as excused + qiyam -> qada.owed becomes 1
    const day3Res = await exports.default.fetch('http://localhost/api/v1/ramadan/day/3', {
      method: 'PUT',
      headers,
      body: JSON.stringify({ status: 'excused', qiyam: true }),
    })
    expect(day3Res.status).toBe(200)
    const day3Body = (await day3Res.json()) as {
      day: { day: number; status: string; qiyam: boolean }
      qada: { owed: number; done: number }
    }
    expect(day3Body.day.status).toBe('excused')
    expect(day3Body.day.qiyam).toBe(true)
    expect(day3Body.qada.owed).toBe(1)

    // Re-putting excused on day 3 stays owed = 1 (idempotent)
    await exports.default.fetch('http://localhost/api/v1/ramadan/day/3', {
      method: 'PUT',
      headers,
      body: JSON.stringify({ status: 'excused' }),
    })
    // Changing day 3 to fasted decrements owed back to 0
    const fixRes = await exports.default.fetch('http://localhost/api/v1/ramadan/day/3', {
      method: 'PUT',
      headers,
      body: JSON.stringify({ status: 'fasted' }),
    })
    const fixBody = (await fixRes.json()) as {
      day: { day: number; status: string; qiyam: boolean }
      qada: { owed: number; done: number }
    }
    expect(fixBody.qada.owed).toBe(0)
    expect(fixBody.day.qiyam).toBe(true)
  })

  it('persists khatm pagesRead and targetDay', async () => {
    await setupTestDb()
    const guest = await createGuest()
    const headers = {
      Authorization: `Bearer ${guest.token}`,
      'Content-Type': 'application/json',
    }

    await exports.default.fetch('http://localhost/api/v1/settings', {
      method: 'PUT',
      headers,
      body: JSON.stringify({ ramadan_preview_day: 5 }),
    })

    const updateRes = await exports.default.fetch('http://localhost/api/v1/ramadan/khatm', {
      method: 'PUT',
      headers,
      body: JSON.stringify({ targetDay: 30, pagesRead: 40 }),
    })
    expect(updateRes.status).toBe(200)
    const { khatm } = (await updateRes.json()) as { khatm: KhatmSummary }
    expect(khatm.targetDay).toBe(30)
    expect(khatm.pagesRead).toBe(40)
    expect(khatm.behindBy).toBe(41)
    expect(khatm.pagesToday).toBe(22)

    const reloadRes = await exports.default.fetch('http://localhost/api/v1/ramadan', { headers })
    const reload = (await reloadRes.json()) as RamadanHubResponse
    expect(reload.khatm).toEqual(khatm)
  })
})
