// Place details, the "all food nearby" search, and what people tell us about a place. Shared, file
// for file, by the web app and the Telegram Mini App.
// - Makan places: details and photos come from Makan (service binding MAKAN_API); reports and halal
//   answers go to Makan's reviewers under a one-way hash of the user, never the user id.
// - OpenStreetMap places: details come from Overpass; halal and "not here" votes are kept in D1
//   (place_votes) and hide a place after HIDE_AFTER_VOTES. Nothing is written to OpenStreetMap.
import {
  hiddenByVotes,
  type AllFoodResponse,
  type DayHours,
  type FoodPlace,
  type HalalAnswer,
  type HalalLevel,
  type MyPlaceVote,
  type PlaceDetail,
  type PlaceHours,
  type PlaceReportIssue,
  type PlaceReportRequest,
  type PlaceVotes,
} from '@shared/placeDetail'

export interface PlacesEnv {
  DB: D1Database
  KV: KVNamespace
  MAKAN_API?: Fetcher
  MAKAN_API_KEY?: string
}

export class PlacesBusyError extends Error {}
export class PlaceNotFoundError extends Error {}

// ---------- OpenStreetMap (Overpass) ----------

// Fastest first: a mirror that hangs would use up the whole budget before the next is tried.
const OVERPASS_MIRRORS = [
  'https://overpass.openstreetmap.fr/api/interpreter',
  'https://overpass-api.de/api/interpreter',
  'https://overpass.private.coffee/api/interpreter',
]
const USER_AGENT = 'Tazkiyah/1.0 (+https://tazkiyah.isnaad.tech)'
const OVERPASS_TRY_MS = 5_000
const OVERPASS_BUDGET_MS = 10_000
const OVERPASS_MIN_TRY_MS = 1_500

export interface OverpassElement {
  type?: string
  id?: number
  lat?: number
  lon?: number
  center?: { lat: number; lon: number }
  tags?: Record<string, string>
}

/** Runs an Overpass query on the first mirror that answers; throws PlacesBusyError if none does. */
export async function overpass(query: string): Promise<OverpassElement[]> {
  const body = new URLSearchParams({ data: query })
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
      return data.elements ?? []
    } catch {
      // Try the next mirror.
    }
  }
  throw new PlacesBusyError()
}

function km(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const rad = Math.PI / 180
  const dLat = (lat2 - lat1) * rad
  const dLon = (lon2 - lon1) * rad
  const a =
    Math.sin(dLat / 2) ** 2 + Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * Math.sin(dLon / 2) ** 2
  return 6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a))
}

function osmName(tags: Record<string, string>, lang: string): string | undefined {
  return tags[`name:${lang}`] ?? tags.name ?? tags['name:en']
}

function osmAddress(tags: Record<string, string>): string | undefined {
  const street = [tags['addr:street'], tags['addr:housenumber']].filter(Boolean).join(' ')
  return street || tags['addr:city'] || undefined
}

const FOOD_RADII_M = [1_500, 4_000] as const
const FOOD_LIMIT = 20
const FOOD_CACHE_TTL_SEC = 24 * 60 * 60
const FOOD_FILTER = '[amenity~"^(restaurant|fast_food|cafe|food_court)$"]'

function foodQuery(lat: number, lon: number, radius: number): string {
  return `[out:json][timeout:12];nwr(around:${radius},${lat},${lon})${FOOD_FILTER};out center tags 80;`
}

/** Named food places, nearest first, without votes. */
export function parseFood(
  elements: OverpassElement[],
  lat: number,
  lon: number,
  lang: string,
): Omit<FoodPlace, 'votes'>[] {
  const places: Omit<FoodPlace, 'votes'>[] = []
  for (const el of elements) {
    const pLat = el.lat ?? el.center?.lat
    const pLon = el.lon ?? el.center?.lon
    const tags = el.tags ?? {}
    const name = osmName(tags, lang)
    if (pLat === undefined || pLon === undefined || !name || !el.type || !el.id) continue
    places.push({
      osmId: `${el.type}/${el.id}`,
      name,
      lat: pLat,
      lon: pLon,
      address: osmAddress(tags),
      cuisine: tags.cuisine?.replace(/_/g, ' ').replace(/;/g, ', '),
      distanceKm: km(lat, lon, pLat, pLon),
    })
  }
  return places.sort((a, b) => a.distanceKm - b.distanceKm).slice(0, FOOD_LIMIT)
}

/** Every café and restaurant near a point, halal or not, with what people have said about each. */
export async function searchAllFood(
  env: PlacesEnv,
  rawLat: number,
  rawLon: number,
  lang: string,
): Promise<AllFoodResponse> {
  const lat = Math.round(rawLat * 1000) / 1000
  const lon = Math.round(rawLon * 1000) / 1000
  const key = `food1:${lang}:${lat.toFixed(3)}:${lon.toFixed(3)}`
  let found = await env.KV.get<Omit<FoodPlace, 'votes'>[]>(key, 'json')
  if (!found) {
    found = []
    for (const radius of FOOD_RADII_M) {
      found = parseFood(await overpass(foodQuery(lat, lon, radius)), lat, lon, lang)
      if (found.length > 0) break
    }
    await env.KV.put(key, JSON.stringify(found), { expirationTtl: FOOD_CACHE_TTL_SEC })
  }
  const votes = await votesFor(
    env,
    found.map((p) => p.osmId),
  )
  const places = found
    .map((p) => ({ ...p, votes: votes.get(p.osmId) ?? emptyVotes() }))
    .filter((p) => !hiddenByVotes(p.votes, 'food'))
  return { places }
}

const OSM_DETAIL_TTL_SEC = 24 * 60 * 60

/** Details of one OpenStreetMap place, with its votes. */
async function osmDetail(
  env: PlacesEnv,
  osmId: string,
  lang: string,
  userId: number,
): Promise<PlaceDetail> {
  const key = `osm1:${osmId}`
  let el = await env.KV.get<OverpassElement>(key, 'json')
  if (!el) {
    const [type, id] = osmId.split('/')
    el = (await overpass(`[out:json][timeout:10];${type}(${id});out center tags;`))[0] ?? null
    if (!el) throw new PlaceNotFoundError()
    await env.KV.put(key, JSON.stringify(el), { expirationTtl: OSM_DETAIL_TTL_SEC })
  }
  const tags = el.tags ?? {}
  const lat = el.lat ?? el.center?.lat
  const lon = el.lon ?? el.center?.lon
  const name = osmName(tags, lang)
  if (lat === undefined || lon === undefined || !name) throw new PlaceNotFoundError()
  const kind = tags.amenity === 'place_of_worship' ? 'mosque' : 'food'
  const image = osmImage(tags)
  const [votes, myVote] = await Promise.all([
    votesFor(env, [osmId]).then((v) => v.get(osmId) ?? emptyVotes()),
    myVoteFor(env, osmId, userId),
  ])
  const [type, id] = osmId.split('/')
  return {
    source: 'osm',
    id: osmId,
    kind,
    name,
    nameLocal: tags.name && tags.name !== name ? tags.name : undefined,
    lat,
    lon,
    address: osmAddress(tags),
    phone: tags.phone ?? tags['contact:phone'],
    website: safeUrl(tags.website ?? tags['contact:website']),
    description: tags.description,
    cuisine: tags.cuisine?.replace(/_/g, ' ').replace(/;/g, ', '),
    hours: tags.opening_hours ? { mode: 'text', text: tags.opening_hours } : undefined,
    photos: image ? [{ url: image, thumbUrl: image }] : [],
    facts: [],
    votes,
    myVote,
    editUrl: `https://www.openstreetmap.org/edit?${type}=${id}`,
  }
}

function safeUrl(url: string | undefined): string | undefined {
  if (!url) return undefined
  const withScheme = /^https?:\/\//i.test(url) ? url : `https://${url}`
  try {
    return new URL(withScheme).protocol === 'https:' || new URL(withScheme).protocol === 'http:'
      ? withScheme
      : undefined
  } catch {
    return undefined
  }
}

/** A photo from the map's own tags: a Wikimedia Commons file or an https image link. */
function osmImage(tags: Record<string, string>): string | undefined {
  const commons = tags.wikimedia_commons
  if (commons?.startsWith('File:')) {
    return `https://commons.wikimedia.org/wiki/Special:FilePath/${encodeURIComponent(commons.slice(5))}?width=800`
  }
  const image = tags.image
  return image && /^https:\/\/\S+\.(jpe?g|png|webp)$/i.test(image) ? image : undefined
}

// ---------- Votes on OpenStreetMap places (D1 place_votes) ----------

function emptyVotes(): PlaceVotes {
  return { halal: 0, notHalal: 0, gone: 0 }
}

export async function votesFor(env: PlacesEnv, osmIds: string[]): Promise<Map<string, PlaceVotes>> {
  const map = new Map<string, PlaceVotes>()
  if (osmIds.length === 0) return map
  const marks = osmIds.map(() => '?').join(',')
  const rows = await env.DB.prepare(
    `SELECT place_key,
            SUM(CASE WHEN halal = 'halal' THEN 1 ELSE 0 END) AS halal,
            SUM(CASE WHEN halal = 'not_halal' THEN 1 ELSE 0 END) AS not_halal,
            SUM(gone) AS gone
     FROM place_votes WHERE place_key IN (${marks}) GROUP BY place_key`,
  )
    .bind(...osmIds)
    .all<{ place_key: string; halal: number; not_halal: number; gone: number }>()
  for (const r of rows.results) {
    map.set(r.place_key, { halal: r.halal, notHalal: r.not_halal, gone: r.gone })
  }
  return map
}

async function myVoteFor(env: PlacesEnv, osmId: string, userId: number): Promise<MyPlaceVote> {
  const row = await env.DB.prepare(
    'SELECT halal, gone FROM place_votes WHERE place_key = ? AND user_id = ?',
  )
    .bind(osmId, userId)
    .first<{ halal: HalalAnswer | null; gone: number }>()
  return { halal: row?.halal ?? null, gone: row?.gone === 1 }
}

/** Sets one user's halal answer and/or "not here" mark on an OpenStreetMap place. */
export async function voteOsm(
  env: PlacesEnv,
  userId: number,
  osmId: string,
  vote: { halal?: HalalAnswer | null; gone?: boolean },
  nowIso: string,
): Promise<{ votes: PlaceVotes; myVote: MyPlaceVote }> {
  const current = await myVoteFor(env, osmId, userId)
  const halal = vote.halal === undefined ? current.halal : vote.halal
  const gone = vote.gone === undefined ? current.gone : vote.gone
  if (halal === null && !gone) {
    await env.DB.prepare('DELETE FROM place_votes WHERE place_key = ? AND user_id = ?')
      .bind(osmId, userId)
      .run()
  } else {
    await env.DB.prepare(
      `INSERT INTO place_votes (place_key, user_id, halal, gone, updated_at) VALUES (?, ?, ?, ?, ?)
       ON CONFLICT(place_key, user_id) DO UPDATE SET halal = excluded.halal, gone = excluded.gone,
         updated_at = excluded.updated_at`,
    )
      .bind(osmId, userId, halal, gone ? 1 : 0, nowIso)
      .run()
  }
  const votes = (await votesFor(env, [osmId])).get(osmId) ?? emptyVotes()
  return { votes, myVote: { halal, gone } }
}

// ---------- Makan ----------

// A service binding ignores the host; it only has to be a valid URL.
const MAKAN_ORIGIN = 'https://makan-api.internal'
const MAKAN_TIMEOUT_MS = 5_000
// Makan's write routes make many database round trips; from far away they take several seconds.
const MAKAN_WRITE_TIMEOUT_MS = 20_000
const VERIFIED = new Set(['team-verified', 'certificate-checked'])
/** Our proxy for Makan's published photos (Makan has no public URL). */
export const MAKAN_MEDIA_PATH = '/api/v1/places/media/'

function makanHeaders(env: PlacesEnv, extra: Record<string, string> = {}): Record<string, string> {
  return { authorization: `Bearer ${env.MAKAN_API_KEY}`, ...extra }
}

function requireMakan(env: PlacesEnv): Fetcher {
  if (!env.MAKAN_API || !env.MAKAN_API_KEY) throw new PlacesBusyError()
  return env.MAKAN_API
}

/** A Makan call. A timeout or a network failure reads as "busy", not as a crash. */
async function callMakan(
  env: PlacesEnv,
  path: string,
  init: RequestInit = {},
  timeoutMs = MAKAN_TIMEOUT_MS,
): Promise<Response> {
  const makan = requireMakan(env)
  try {
    return await makan.fetch(
      new Request(`${MAKAN_ORIGIN}${path}`, { ...init, signal: AbortSignal.timeout(timeoutMs) }),
    )
  } catch {
    throw new PlacesBusyError()
  }
}

async function sha256Hex(text: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('')
}

/**
 * Who a report is from, as Makan sees it: the same person each time, but not who they are.
 * `app` keeps the web app's and the Telegram app's user numbers apart.
 */
export async function makanActor(app: 'web' | 'tg', userId: number): Promise<string> {
  return `tazkiyah-${app}:${(await sha256Hex(`tazkiyah-${app}:${userId}`)).slice(0, 32)}`
}

interface MakanPlace {
  id: string
  name: string
  name_local: string | null
  category: string
  lat: number
  lon: number
  area: { name: string } | null
  address: string | null
  landmark: string | null
  phone: string | null
  website?: string | null
  whatsapp?: string | null
  telegram?: string | null
  description: string | null
  halal_level: HalalLevel | null
  halal_note: string | null
  verification: string
  last_verified_at: string | null
  facts: Record<string, 'yes' | 'no'>
  hours:
    | { mode: 'unknown' }
    | { mode: 'same-every-day'; open: string; close: string }
    | { mode: 'by-day'; days: Record<string, DayHours> }
  photos: { url: string; thumb_url: string; alt: string | null; credit: string | null }[]
}

function makanMediaUrl(path: string): string {
  return MAKAN_MEDIA_PATH + path.replace(/^\/v1\/media\//, '')
}

export function fromMakanPlace(p: MakanPlace): PlaceDetail {
  const hours: PlaceHours | undefined = p.hours.mode === 'unknown' ? undefined : p.hours
  return {
    source: 'makan',
    id: p.id,
    kind: p.category === 'masjids' ? 'mosque' : 'food',
    name: p.name,
    nameLocal: p.name_local ?? undefined,
    lat: p.lat,
    lon: p.lon,
    address: [p.address, p.area?.name].filter(Boolean).join(', ') || undefined,
    landmark: p.landmark ?? undefined,
    phone: p.phone ?? undefined,
    website: safeUrl(p.website ?? undefined),
    whatsapp: p.whatsapp ?? undefined,
    telegram: p.telegram?.replace(/^@/, '') ?? undefined,
    description: p.description ?? undefined,
    hours,
    photos: p.photos.map((ph) => ({
      url: makanMediaUrl(ph.url),
      thumbUrl: makanMediaUrl(ph.thumb_url),
      alt: ph.alt ?? undefined,
      credit: ph.credit ?? undefined,
    })),
    halalLevel: p.halal_level ?? undefined,
    halalNote: p.halal_note ?? undefined,
    verified: VERIFIED.has(p.verification),
    lastVerifiedAt: p.last_verified_at ?? undefined,
    facts: Object.entries(p.facts).map(([code, v]) => ({ code, yes: v === 'yes' })),
  }
}

async function makanDetail(env: PlacesEnv, placeId: string): Promise<PlaceDetail> {
  const res = await callMakan(env, `/v1/places/${encodeURIComponent(placeId)}`, {
    headers: makanHeaders(env),
  })
  if (res.status === 404) throw new PlaceNotFoundError()
  if (!res.ok) throw new PlacesBusyError()
  return fromMakanPlace((await res.json()) as MakanPlace)
}

export async function getPlaceDetail(
  env: PlacesEnv,
  source: 'makan' | 'osm',
  id: string,
  lang: string,
  userId: number,
): Promise<PlaceDetail> {
  return source === 'makan' ? makanDetail(env, id) : osmDetail(env, id, lang, userId)
}

/** Makan's report body for each issue a user can pick. */
const REPORT_BODY: Record<PlaceReportIssue, { issues: string[]; status_reason?: string }> = {
  name: { issues: ['identity'] },
  photo: { issues: ['photos'] },
  gone: { issues: ['status'], status_reason: 'does-not-exist' },
  closed: { issues: ['status'], status_reason: 'closed' },
  location: { issues: ['location'] },
  halal: { issues: ['halal'] },
  other: { issues: ['other'] },
}

/** Sends a report to Makan's review queue. A repeat of the same report counts once. */
export async function reportMakanPlace(
  env: PlacesEnv,
  actor: string,
  report: PlaceReportRequest,
): Promise<void> {
  const idempotencyKey = (await sha256Hex(`${actor}:${report.placeId}:${report.issue}`)).slice(
    0,
    40,
  )
  const name = report.issue === 'name' ? report.name?.trim() : undefined
  const res = await callMakan(
    env,
    '/v1/reports',
    {
      method: 'POST',
      headers: makanHeaders(env, {
        'content-type': 'application/json',
        'x-makan-actor': actor,
        'idempotency-key': idempotencyKey,
      }),
      body: JSON.stringify({
        place: report.placeId,
        ...REPORT_BODY[report.issue],
        details: report.details?.trim() || null,
        ...(name ? { corrections: { name } } : {}),
      }),
    },
    MAKAN_WRITE_TIMEOUT_MS,
  )
  if (res.status === 404) throw new PlaceNotFoundError()
  // 409: this user already sent this report with other words; the first one stands.
  if (!res.ok && res.status !== 409) throw new PlacesBusyError()
}

/** "Halal as listed" or "not halal" on a Makan food place, as a Makan confirmation. */
export async function confirmMakanPlace(
  env: PlacesEnv,
  actor: string,
  placeId: string,
  answer: HalalAnswer,
): Promise<void> {
  const res = await callMakan(
    env,
    `/v1/places/${encodeURIComponent(placeId)}/confirmations`,
    {
      method: 'POST',
      headers: makanHeaders(env, {
        'content-type': 'application/json',
        'x-makan-actor': actor,
      }),
      body: JSON.stringify({ answer: answer === 'halal' ? 'open-and-same' : 'not-halal' }),
    },
    MAKAN_WRITE_TIMEOUT_MS,
  )
  if (res.status === 404) throw new PlaceNotFoundError()
  // 409: answered for this place in the last 30 days; Makan keeps the first answer.
  if (!res.ok && res.status !== 409) throw new PlacesBusyError()
}

const MEDIA_KEY_RE = /^places\/[a-z0-9_]{1,40}\/[a-z0-9_-]{1,60}\.webp$/

/** A published Makan photo, streamed through this Worker and cached for a year. */
export async function makanMedia(env: PlacesEnv, key: string): Promise<Response> {
  if (!MEDIA_KEY_RE.test(key)) return new Response('Not found', { status: 404 })
  const res = await callMakan(env, `/v1/media/${key}`, { headers: makanHeaders(env) })
  if (!res.ok) return new Response('Not found', { status: 404 })
  const headers = new Headers({
    'content-type': res.headers.get('content-type') ?? 'image/webp',
    'cache-control': 'public, max-age=31536000, immutable',
  })
  return new Response(res.body, { headers })
}
