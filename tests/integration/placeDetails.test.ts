import { env, exports } from 'cloudflare:workers'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { AllFoodResponse, PlaceDetail } from '@shared/placeDetail'
import type { GuestAuthResponse } from '@shared/types'
import { createApiApp } from '../../worker/api/index'
import { setupTestDb } from './setup'

const dummyCtx = {
  waitUntil() {},
  passThroughOnException() {},
} as unknown as ExecutionContext

async function guestHeaders(): Promise<Record<string, string>> {
  const res = await exports.default.fetch('http://localhost/api/v1/auth/guest', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ lang: 'en', tz: 'UTC' }),
  })
  const guest = (await res.json()) as GuestAuthResponse
  return { Authorization: `Bearer ${guest.token}`, 'Content-Type': 'application/json' }
}

const overpass = (elements: unknown[]) =>
  new Response(JSON.stringify({ elements }), { status: 200 })

describe('Place details, all food and votes', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('lists every food place nearby and hides one after five "not halal" votes', async () => {
    await setupTestDb()
    const app = createApiApp()
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      overpass([
        {
          type: 'node',
          id: 11,
          lat: 9.031,
          lon: 38.741,
          tags: { amenity: 'cafe', name: 'Tomoca' },
        },
        {
          type: 'way',
          id: 12,
          center: { lat: 9.033, lon: 38.742 },
          tags: { amenity: 'restaurant', name: 'Yod Abyssinia', cuisine: 'ethiopian' },
        },
      ]),
    )
    const voters = await Promise.all([1, 2, 3, 4, 5].map(() => guestHeaders()))
    for (const headers of voters) {
      const res = await app.fetch(
        new Request('http://localhost/api/v1/places/vote', {
          method: 'POST',
          headers,
          body: JSON.stringify({ osmId: 'node/11', halal: 'not_halal' }),
        }),
        env,
        dummyCtx,
      )
      expect(res.status).toBe(200)
    }

    const res = await app.fetch(
      new Request('http://localhost/api/v1/places/food?lat=9.0301&lon=38.7402', {
        headers: voters[0]!,
      }),
      env,
      dummyCtx,
    )
    const body = (await res.json()) as AllFoodResponse
    expect(body.places.map((p) => p.name)).toEqual(['Yod Abyssinia'])
    expect(body.places[0]).toMatchObject({ osmId: 'way/12', cuisine: 'ethiopian' })
  })

  it('shows a Makan place with its photos through our media path', async () => {
    await setupTestDb()
    const headers = await guestHeaders()
    const app = createApiApp()
    const makan = {
      fetch: vi.fn(
        async () =>
          new Response(
            JSON.stringify({
              id: 'plc_anwar',
              name: 'Grand Anwar Mosque',
              name_local: 'ታላቁ አንዋር መስጂድ',
              category: 'masjids',
              lat: 9.0327,
              lon: 38.7408,
              area: { name: 'Merkato' },
              address: null,
              landmark: null,
              phone: null,
              description: null,
              halal_level: null,
              halal_note: null,
              verification: 'team-verified',
              last_verified_at: '2026-11-01T00:00:00Z',
              facts: { jumuah: 'yes' },
              hours: { mode: 'unknown' },
              photos: [
                {
                  url: '/v1/media/places/plc_anwar/pho_1.webp',
                  thumb_url: '/v1/media/places/plc_anwar/pho_1-thumb.webp',
                  alt: 'The minaret',
                  credit: 'Weam',
                },
              ],
            }),
            { status: 200 },
          ),
      ),
    } as unknown as Fetcher
    const res = await app.fetch(
      new Request('http://localhost/api/v1/places/detail?source=makan&id=plc_anwar', { headers }),
      { ...env, MAKAN_API: makan, MAKAN_API_KEY: 'test-key' },
      dummyCtx,
    )
    const detail = (await res.json()) as PlaceDetail
    expect(detail).toMatchObject({
      kind: 'mosque',
      verified: true,
      address: 'Merkato',
      facts: [{ code: 'jumuah', yes: true }],
      photos: [
        {
          url: '/api/v1/places/media/places/plc_anwar/pho_1.webp',
          thumbUrl: '/api/v1/places/media/places/plc_anwar/pho_1-thumb.webp',
        },
      ],
    })
    expect(detail.hours).toBeUndefined()
  })

  it('sends "not halal" on a Makan place as a Makan confirmation', async () => {
    await setupTestDb()
    const headers = await guestHeaders()
    const app = createApiApp()
    const makanFetch = vi.fn(async (_req: Request) => new Response('{}', { status: 201 }))
    const res = await app.fetch(
      new Request('http://localhost/api/v1/places/confirm', {
        method: 'POST',
        headers,
        body: JSON.stringify({ placeId: 'plc_x', answer: 'not_halal' }),
      }),
      { ...env, MAKAN_API: { fetch: makanFetch } as unknown as Fetcher, MAKAN_API_KEY: 'k' },
      dummyCtx,
    )
    expect(res.status).toBe(202)
    const req = makanFetch.mock.calls[0]![0]
    expect(new URL(req.url).pathname).toBe('/v1/places/plc_x/confirmations')
    expect(await req.json()).toEqual({ answer: 'not-halal' })
  })

  it('serves only published Makan photos, without a token', async () => {
    const app = createApiApp()
    const makanFetch = vi.fn(async () => new Response('img', { status: 200 }))
    const withMakan = {
      ...env,
      MAKAN_API: { fetch: makanFetch } as unknown as Fetcher,
      MAKAN_API_KEY: 'k',
    }
    const ok = await app.fetch(
      new Request('http://localhost/api/v1/places/media/places/plc_a/pho_b-thumb.webp'),
      withMakan,
      dummyCtx,
    )
    expect(ok.status).toBe(200)
    expect(ok.headers.get('cache-control')).toContain('immutable')
    const privateKey = await app.fetch(
      new Request('http://localhost/api/v1/places/media/private/submissions/sub_a/pho_b.jpg'),
      withMakan,
      dummyCtx,
    )
    expect(privateKey.status).toBe(404)
    expect(makanFetch).toHaveBeenCalledTimes(1)
  })
})
