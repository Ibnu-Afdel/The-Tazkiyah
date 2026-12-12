// Nearby mosques and halal food, as in the Telegram app: Makan first; OpenStreetMap (Overpass)
// fills in mosques where Makan has few. Cached in KV by a rounded location (about 100 m), never by user.
import { haversineKm } from '@shared/iftar'
import type { NearbyPlace, NearbyPlaceKind } from '@shared/types'
import type { WorkerBindings } from '../env'
import { makanConfigured, searchMakan } from './makan'

const CACHE_PREFIX = 'places4:'
const CACHE_TTL_MAKAN_SEC = 6 * 60 * 60
const CACHE_TTL_OSM_SEC = 24 * 60 * 60
/** An answer taken while Makan was down is kept briefly, so Makan's data returns soon. */
const CACHE_TTL_FALLBACK_SEC = 15 * 60
const MAX_RESULTS = 6
/** Below this many Makan mosques, OSM mosques are added. */
const MIN_MAKAN_MOSQUES = 3
/** An OSM place this close to a Makan one is taken to be the same place. */
const SAME_PLACE_KM = 0.075
const RADII_M = [2_000, 6_000] as const
// Fastest first: a mirror that hangs would use up the whole budget before the next is tried.
const OVERPASS_MIRRORS = [
  'https://overpass.openstreetmap.fr/api/interpreter',
  'https://overpass-api.de/api/interpreter',
  'https://overpass.private.coffee/api/interpreter',
]
const USER_AGENT = 'TazkiyahPWA/1.0 (+https://tazkiyah.isnaad.tech)'
/** One slow mirror should not hold the screen: 5 s a try, 10 s in all. */
const OVERPASS_TRY_MS = 5_000
const OVERPASS_BUDGET_MS = 10_000
const OVERPASS_MIN_TRY_MS = 1_500

export class PlacesUnavailableError extends Error {}

function cacheKey(kind: NearbyPlaceKind, lat: number, lon: number, lang: string): string {
  return `${CACHE_PREFIX}${kind}:${lang}:${lat.toFixed(3)}:${lon.toFixed(3)}`
}

export async function findNearby(
  env: WorkerBindings,
  kind: NearbyPlaceKind,
  rawLat: number,
  rawLon: number,
  lang: string,
): Promise<NearbyPlace[]> {
  const lat = Math.round(rawLat * 1000) / 1000
  const lon = Math.round(rawLon * 1000) / 1000
  const key = cacheKey(kind, lat, lon, lang)
  const cached = await env.KV.get<NearbyPlace[]>(key, 'json')
  if (cached) return cached

  const useMakan = makanConfigured(env)
  let makan: NearbyPlace[] | null = null
  if (useMakan) {
    try {
      makan = await searchMakan(env, kind, lat, lon)
    } catch (error) {
      console.error(JSON.stringify({ event: 'makan_nearby_failed', kind, error: String(error) }))
    }
  }

  let places: NearbyPlace[]
  if (kind === 'halal' && useMakan) {
    // With Makan, halal food comes from Makan only: a wrong "halal" is worse than none.
    if (makan === null) throw new PlacesUnavailableError()
    places = makan
  } else if (makan !== null && makan.length >= MIN_MAKAN_MOSQUES) {
    places = makan
  } else {
    let osm: NearbyPlace[]
    try {
      osm = await searchOsm(kind, lat, lon, lang)
    } catch (error) {
      if (makan === null) throw error
      osm = []
    }
    places = mergeMakanFirst(makan ?? [], osm)
  }

  const onlyOsm = places.every((p) => p.source === 'osm')
  const ttl =
    useMakan && makan === null
      ? CACHE_TTL_FALLBACK_SEC
      : onlyOsm
        ? CACHE_TTL_OSM_SEC
        : CACHE_TTL_MAKAN_SEC
  await env.KV.put(key, JSON.stringify(places), { expirationTtl: ttl })
  return places
}

/** Makan places, plus OSM places not within 75 m of one, nearest first, at most six. */
export function mergeMakanFirst(makan: NearbyPlace[], osm: NearbyPlace[]): NearbyPlace[] {
  const extra = osm.filter(
    (o) => !makan.some((m) => haversineKm(m.lat, m.lon, o.lat, o.lon) <= SAME_PLACE_KM),
  )
  return sortAndTrim([...makan, ...extra])
}

function sortAndTrim(places: NearbyPlace[]): NearbyPlace[] {
  return places.sort((a, b) => a.distanceKm - b.distanceKm).slice(0, MAX_RESULTS)
}

async function searchOsm(
  kind: NearbyPlaceKind,
  lat: number,
  lon: number,
  lang: string,
): Promise<NearbyPlace[]> {
  let places: NearbyPlace[] = []
  for (const radius of RADII_M) {
    places = await searchOverpass(kind, lat, lon, radius, lang)
    if (places.length > 0) break
  }
  return places
}

interface OverpassElement {
  lat?: number
  lon?: number
  center?: { lat: number; lon: number }
  tags?: Record<string, string>
}

export function overpassQuery(
  kind: NearbyPlaceKind,
  lat: number,
  lon: number,
  radius: number,
): string {
  const around = `(around:${radius},${lat},${lon})`
  const filter =
    kind === 'mosque'
      ? '[amenity=place_of_worship][religion=muslim]'
      : '[amenity~"^(restaurant|fast_food|cafe|food_court)$"]["diet:halal"~"^(yes|only)$"]'
  return `[out:json][timeout:12];nwr${around}${filter};out center tags 40;`
}

/** Names in the user's language when the map has one, else the local name. */
export function parseOverpass(
  elements: OverpassElement[],
  lat: number,
  lon: number,
  lang: string,
): NearbyPlace[] {
  const places: NearbyPlace[] = []
  for (const el of elements) {
    const pLat = el.lat ?? el.center?.lat
    const pLon = el.lon ?? el.center?.lon
    if (pLat === undefined || pLon === undefined) continue
    const tags = el.tags ?? {}
    const name = tags[`name:${lang}`] ?? tags.name ?? tags['name:en']
    if (!name) continue
    const street = [tags['addr:street'], tags['addr:housenumber']].filter(Boolean).join(' ')
    places.push({
      name,
      lat: pLat,
      lon: pLon,
      address: street || tags['addr:city'] || undefined,
      distanceKm: haversineKm(lat, lon, pLat, pLon),
      source: 'osm',
    })
  }
  return sortAndTrim(places)
}

async function searchOverpass(
  kind: NearbyPlaceKind,
  lat: number,
  lon: number,
  radius: number,
  lang: string,
): Promise<NearbyPlace[]> {
  const body = new URLSearchParams({ data: overpassQuery(kind, lat, lon, radius) })
  const deadline = Date.now() + OVERPASS_BUDGET_MS
  for (const url of OVERPASS_MIRRORS) {
    const left = deadline - Date.now()
    if (left < OVERPASS_MIN_TRY_MS) break
    try {
      const res = await fetch(url, {
        method: 'POST',
        body,
        headers: { 'User-Agent': USER_AGENT },
        signal: AbortSignal.timeout(Math.min(OVERPASS_TRY_MS, left)),
      })
      if (!res.ok) continue
      const data = (await res.json()) as { elements?: OverpassElement[] }
      return parseOverpass(data.elements ?? [], lat, lon, lang)
    } catch {
      // Try the next mirror.
    }
  }
  throw new PlacesUnavailableError()
}

/** Telegram link to Weam's "add a place" flow, or null when no bot is set. */
export function suggestPlaceUrl(env: WorkerBindings): string | null {
  const username = env.MAKAN_BOT_USERNAME?.trim()
  return username ? `https://t.me/${username}?start=add` : null
}
