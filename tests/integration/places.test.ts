import { env, exports } from 'cloudflare:workers'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { GuestAuthResponse, NearbyMosqueItem } from '@shared/types'
import { createApiApp } from '../../worker/api/index'
import { setupTestDb } from './setup'

const dummyCtx = {
  waitUntil() {},
  passThroughOnException() {},
} as unknown as ExecutionContext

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

describe('Nearby mosques API', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('expands 3km to 10km when fewer than 3 mosques and caches in KV for 24h', async () => {
    await setupTestDb()
    const headers = await createHeaders()
    const app = createApiApp()

    const fetchMock = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            elements: [
              { type: 'node', id: 1, lat: 9.031, lon: 38.741, tags: { name: 'Anwar Mosque' } },
            ],
          }),
          { status: 200 },
        ),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            elements: [
              { type: 'node', id: 1, lat: 9.031, lon: 38.741, tags: { name: 'Anwar Mosque' } },
              {
                type: 'way',
                id: 2,
                center: { lat: 9.045, lon: 38.75 },
                tags: { name: 'Nur Mosque', 'addr:street': 'Churchill Ave' },
              },
              { type: 'node', id: 3, lat: 9.02, lon: 38.74, tags: { 'name:en': 'Bole Masjid' } },
            ],
          }),
          { status: 200 },
        ),
      )

    const res1 = await app.fetch(
      new Request('http://localhost/api/v1/places/mosques?lat=9.0301&lon=38.7402', { headers }),
      env,
      dummyCtx,
    )
    expect(res1.status).toBe(200)
    const body1 = (await res1.json()) as { mosques: NearbyMosqueItem[]; cached: boolean }
    expect(body1.cached).toBe(false)
    expect(body1.mosques).toHaveLength(3)
    expect(fetchMock).toHaveBeenCalledTimes(2)

    // Second request within same 3-decimal rounded cell hits KV cache
    const res2 = await app.fetch(
      new Request('http://localhost/api/v1/places/mosques?lat=9.0304&lon=38.7404', { headers }),
      env,
      dummyCtx,
    )
    expect(res2.status).toBe(200)
    const body2 = (await res2.json()) as { mosques: NearbyMosqueItem[]; cached: boolean }
    expect(body2.cached).toBe(true)
    expect(body2.mosques).toHaveLength(3)
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })

  it('returns friendly 503 maps_busy error when Overpass mirrors fail', async () => {
    await setupTestDb()
    const headers = await createHeaders()
    const app = createApiApp()

    vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('busy', { status: 504 }))

    const res = await app.fetch(
      new Request('http://localhost/api/v1/places/mosques?lat=12.345&lon=45.678', { headers }),
      env,
      dummyCtx,
    )
    expect(res.status).toBe(503)
    const err = (await res.json()) as { error: { code: string; message: string } }
    expect(err.error.code).toBe('maps_busy')
  })
})
