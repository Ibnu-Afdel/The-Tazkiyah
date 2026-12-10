import { Hono } from 'hono'
import { haversineKm } from '@shared/iftar'
import type { NearbyMosqueItem } from '@shared/types'
import { requireAuth } from '../auth/middleware'
import type { WorkerEnv } from '../env'
import { AppError } from '../lib/errors'
import { rateLimitMiddleware } from '../lib/rateLimit'

const OVERPASS_MIRRORS = [
  'https://overpass.private.coffee/api/interpreter',
  'https://maps.vk.com/osm/tools/overpass/api/interpreter',
] as const

const MOSQUE_CACHE_TTL_SECONDS = 86_400

interface OverpassElement {
  type: 'node' | 'way' | 'relation'
  id: number
  lat?: number
  lon?: number
  center?: { lat: number; lon: number }
  tags?: Record<string, string | undefined>
}

interface OverpassResponse {
  elements?: OverpassElement[]
}

async function queryOverpass(
  lat: number,
  lon: number,
  radiusMeters: number,
): Promise<OverpassElement[]> {
  const query = `[out:json][timeout:7];(node["amenity"="place_of_worship"]["religion"="muslim"](around:${radiusMeters},${lat},${lon});way["amenity"="place_of_worship"]["religion"="muslim"](around:${radiusMeters},${lat},${lon}););out center tags 30;`
  const body = `data=${encodeURIComponent(query)}`

  let lastError: unknown = null
  for (const endpoint of OVERPASS_MIRRORS) {
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), 8000)
    try {
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8',
          'User-Agent': 'TazkiyahPWA/1.0 (+https://the-tazkiyah.weamv3.workers.dev)',
        },
        body,
        signal: controller.signal,
      })
      if (!res.ok) {
        lastError = new Error(`Overpass HTTP ${res.status}`)
        continue
      }
      const data = (await res.json()) as OverpassResponse
      return Array.isArray(data.elements) ? data.elements : []
    } catch (err) {
      lastError = err
    } finally {
      clearTimeout(timer)
    }
  }
  throw lastError ?? new Error('Overpass unavailable')
}

function mapElements(
  elements: OverpassElement[],
  originLat: number,
  originLon: number,
): NearbyMosqueItem[] {
  const seen = new Set<string>()
  const items: NearbyMosqueItem[] = []

  for (const el of elements) {
    const elLat = el.lat ?? el.center?.lat
    const elLon = el.lon ?? el.center?.lon
    if (elLat === undefined || elLon === undefined) continue
    const key = `${el.type}:${el.id}`
    if (seen.has(key)) continue
    seen.add(key)

    const tags = el.tags ?? {}
    const name = tags.name ?? tags['name:en'] ?? tags['name:ar'] ?? 'Mosque'
    const street = [tags['addr:housenumber'], tags['addr:street']].filter(Boolean).join(' ')
    const city = tags['addr:city'] ?? tags['addr:suburb'] ?? ''
    const address = [street, city].filter(Boolean).join(', ') || null
    const dist = haversineKm(originLat, originLon, elLat, elLon)

    items.push({
      id: key,
      name,
      lat: elLat,
      lon: elLon,
      distanceKm: Math.round(dist * 100) / 100,
      address,
    })
  }

  items.sort((a, b) => a.distanceKm - b.distanceKm)
  return items.slice(0, 20)
}

export const placesRoutes = new Hono<WorkerEnv>()

const authGuard = requireAuth()
const defaultRateLimit = rateLimitMiddleware({
  bucket: 'api_default',
  limit: 60,
  windowSeconds: 60,
})

placesRoutes.use('/places/*', authGuard, defaultRateLimit)

placesRoutes.get('/places/mosques', async (c) => {
  const lat = Number(c.req.query('lat'))
  const lon = Number(c.req.query('lon'))
  if (
    !Number.isFinite(lat) ||
    !Number.isFinite(lon) ||
    lat < -90 ||
    lat > 90 ||
    lon < -180 ||
    lon > 180
  ) {
    throw new AppError(400, 'validation_error', 'Valid lat and lon are required.')
  }

  const lat3 = Math.round(lat * 1000) / 1000
  const lon3 = Math.round(lon * 1000) / 1000
  const cacheKey = `places:mosques:${lat3.toFixed(3)}:${lon3.toFixed(3)}`

  const cached = await c.env.KV.get<NearbyMosqueItem[]>(cacheKey, 'json')
  if (cached) {
    return c.json({ mosques: cached, cached: true })
  }

  try {
    let elements = await queryOverpass(lat3, lon3, 3000)
    if (elements.length < 3) {
      elements = await queryOverpass(lat3, lon3, 10_000)
    }
    const mosques = mapElements(elements, lat3, lon3)
    await c.env.KV.put(cacheKey, JSON.stringify(mosques), {
      expirationTtl: MOSQUE_CACHE_TTL_SECONDS,
    })
    return c.json({ mosques, cached: false })
  } catch {
    throw new AppError(503, 'maps_busy', 'Maps are busy, try again')
  }
})
