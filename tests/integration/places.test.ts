import { env, exports } from 'cloudflare:workers'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { GuestAuthResponse, NearbyPlacesResponse } from '@shared/types'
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
  return { Authorization: `Bearer ${guest.token}` }
}

function overpass(elements: unknown[]): Response {
  return new Response(JSON.stringify({ elements }), { status: 200 })
}

function makanFetcher(data: unknown[]): Fetcher {
  return {
    fetch: vi.fn(async () => new Response(JSON.stringify({ data }), { status: 200 })),
  } as unknown as Fetcher
}

const noMakan = { ...env, MAKAN_API: undefined, MAKAN_API_KEY: undefined }

describe('Nearby places API', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('widens 2 km to 6 km when OSM finds nothing, then answers from the cache', async () => {
    await setupTestDb()
    const headers = await createHeaders()
    const app = createApiApp()
    const fetchMock = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(overpass([]))
      .mockResolvedValueOnce(
        overpass([
          { type: 'node', id: 1, lat: 9.031, lon: 38.741, tags: { name: 'Anwar Mosque' } },
          { type: 'way', id: 2, center: { lat: 9.045, lon: 38.75 }, tags: { name: 'Nur Mosque' } },
          { type: 'node', id: 3, lat: 9.02, lon: 38.74 },
        ]),
      )

    const url = 'http://localhost/api/v1/places/nearby?kind=mosque&lat=9.0301&lon=38.7402'
    const res = await app.fetch(new Request(url, { headers }), noMakan, dummyCtx)
    expect(res.status).toBe(200)
    const body = (await res.json()) as NearbyPlacesResponse
    expect(body.places.map((p) => p.name)).toEqual(['Anwar Mosque', 'Nur Mosque'])
    expect(body.places.every((p) => p.source === 'osm')).toBe(true)
    expect(body.suggestUrl).toBe('https://t.me/UseWeamBot?start=add')
    expect(fetchMock).toHaveBeenCalledTimes(2)

    const again = await app.fetch(
      new Request('http://localhost/api/v1/places/nearby?kind=mosque&lat=9.0304&lon=38.7404', {
        headers,
      }),
      noMakan,
      dummyCtx,
    )
    expect(((await again.json()) as NearbyPlacesResponse).places).toHaveLength(2)
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })

  it('takes halal food from Makan only and marks verified places', async () => {
    await setupTestDb()
    const headers = await createHeaders()
    const app = createApiApp()
    const fetchMock = vi.spyOn(globalThis, 'fetch')
    const makan = makanFetcher([
      {
        id: 'plc_hayat',
        name: 'Hayat Restaurant',
        lat: 9.01,
        lon: 38.76,
        area: { name: 'Bole' },
        verification: 'team-verified',
        halal_level: 'fully-halal',
        distance_m: 1200,
      },
    ])
    const res = await app.fetch(
      new Request('http://localhost/api/v1/places/nearby?kind=halal&lat=9.011&lon=38.761', {
        headers,
      }),
      { ...env, MAKAN_API: makan, MAKAN_API_KEY: 'test-key' },
      dummyCtx,
    )
    const body = (await res.json()) as NearbyPlacesResponse
    expect(body.places).toEqual([
      {
        name: 'Hayat Restaurant',
        lat: 9.01,
        lon: 38.76,
        address: 'Bole',
        distanceKm: 1.2,
        source: 'makan',
        verified: true,
        makanId: 'plc_hayat',
        halalLevel: 'fully-halal',
      },
    ])
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('returns 503 maps_busy when every Overpass mirror fails', async () => {
    await setupTestDb()
    const headers = await createHeaders()
    const app = createApiApp()
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('busy', { status: 504 }))

    const res = await app.fetch(
      new Request('http://localhost/api/v1/places/nearby?kind=mosque&lat=12.345&lon=45.678', {
        headers,
      }),
      noMakan,
      dummyCtx,
    )
    expect(res.status).toBe(503)
    expect(((await res.json()) as { error: { code: string } }).error.code).toBe('maps_busy')
  })

  it('sends a report to Makan under a hashed actor, never the user id', async () => {
    await setupTestDb()
    const headers = await createHeaders()
    const app = createApiApp()
    const makanFetch = vi.fn(async (_req: Request) => new Response('{}', { status: 202 }))
    const reportEnv = {
      ...env,
      MAKAN_API: { fetch: makanFetch } as unknown as Fetcher,
      MAKAN_API_KEY: 'test-key',
    }
    const send = (body: unknown) =>
      app.fetch(
        new Request('http://localhost/api/v1/places/report', {
          method: 'POST',
          headers: { ...headers, 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
        }),
        reportEnv,
        dummyCtx,
      )

    const res = await send({ placeId: 'plc_hayat', issue: 'closed', details: ' Shut for months ' })
    expect(res.status).toBe(202)
    const req = makanFetch.mock.calls[0]![0]
    expect(new URL(req.url).pathname).toBe('/v1/reports')
    expect(req.headers.get('x-makan-actor')).toMatch(/^tazkiyah-web:[0-9a-f]{32}$/)
    expect(req.headers.get('idempotency-key')).toMatch(/^[0-9a-f]{40}$/)
    expect(await req.json()).toEqual({
      place: 'plc_hayat',
      issues: ['status'],
      status_reason: 'closed',
      details: 'Shut for months',
    })

    expect((await send({ placeId: 'plc_hayat', issue: 'pork' })).status).toBe(400)
    expect(makanFetch).toHaveBeenCalledTimes(1)
  })
})
