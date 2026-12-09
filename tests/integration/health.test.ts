import { exports } from 'cloudflare:workers'
import { describe, expect, it } from 'vitest'
import type { ApiErrorBody, HealthResponse } from '@shared/types'
import { enforceRateLimit } from '../../worker/lib/rateLimit'
import { setupTestDb } from './setup'

describe('Worker health and D1 core', () => {
  it('returns ok, version, and time from GET /api/v1/health', async () => {
    const res = await exports.default.fetch('http://localhost/api/v1/health')
    expect(res.status).toBe(200)
    expect(res.headers.get('X-Content-Type-Options')).toBe('nosniff')

    const body = (await res.json()) as HealthResponse
    expect(body.ok).toBe(true)
    expect(body.version).toBe('2026.12.09')
    expect(Number.isNaN(Date.parse(body.time))).toBe(false)
  })

  it('returns standard JSON error for unknown /api/v1 routes', async () => {
    const res = await exports.default.fetch('http://localhost/api/v1/does-not-exist')
    expect(res.status).toBe(404)

    const body = (await res.json()) as ApiErrorBody
    expect(body.error.code).toBe('not_found')
    expect(typeof body.error.message).toBe('string')
  })

  it('applies 0001_core.sql migration and enforces D1 rate limits', async () => {
    const db = await setupTestDb()
    const tables = await db
      .prepare("SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name")
      .all<{ name: string }>()
    const names = tables.results.map((r) => r.name)
    expect(names).toContain('users')
    expect(names).toContain('sessions')
    expect(names).toContain('rate_limits')

    await enforceRateLimit(db, 'test:key', 2, 60, 1_700_000_000_000)
    await enforceRateLimit(db, 'test:key', 2, 60, 1_700_000_001_000)
    await expect(enforceRateLimit(db, 'test:key', 2, 60, 1_700_000_002_000)).rejects.toMatchObject({
      status: 429,
      code: 'rate_limited',
    })
  })
})
