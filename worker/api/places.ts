// Nearby mosques and halal food, every food place nearby, place details, and what people tell us
// about a place (worker/places). Coordinates are rounded and never stored per user.
import { Hono, type Context } from 'hono'
import {
  hiddenByVotes,
  MAKAN_ID_RE,
  OSM_ID_RE,
  type HalalAnswer,
  type PlaceReportIssue,
} from '@shared/placeDetail'
import type { NearbyPlacesResponse } from '@shared/types'
import { requireAuth } from '../auth/middleware'
import type { WorkerEnv } from '../env'
import { AppError } from '../lib/errors'
import { rateLimitMiddleware } from '../lib/rateLimit'
import { findNearby, PlacesUnavailableError, suggestPlaceUrl } from '../places'
import {
  confirmMakanPlace,
  getPlaceDetail,
  makanActor,
  makanMedia,
  PlaceNotFoundError,
  PlacesBusyError,
  reportMakanPlace,
  searchAllFood,
  voteOsm,
  votesFor,
} from '../places/details'

const REPORT_ISSUES: readonly PlaceReportIssue[] = [
  'name',
  'photo',
  'gone',
  'closed',
  'location',
  'halal',
  'other',
]
const MAX_DETAILS = 500
const MAX_NAME = 120

export const placesRoutes = new Hono<WorkerEnv>()

// Published Makan photos are public; <img> cannot send a token.
placesRoutes.get('/places/media/*', async (c) => {
  const key = c.req.path.split('/places/media/')[1] ?? ''
  try {
    return await makanMedia(c.env, key)
  } catch {
    return c.text('Not found', 404)
  }
})

placesRoutes.use(
  '/places/*',
  requireAuth(),
  rateLimitMiddleware({ bucket: 'places', limit: 30, windowSeconds: 60 }),
)

function readPoint(c: Context<WorkerEnv>): { lat: number; lon: number } {
  const lat = Number(c.req.query('lat'))
  const lon = Number(c.req.query('lon'))
  if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) {
    throw new AppError(400, 'validation_error', 'Valid lat and lon are required.')
  }
  return { lat, lon }
}

async function placesCall<T>(work: () => Promise<T>): Promise<T> {
  try {
    return await work()
  } catch (err) {
    if (err instanceof PlaceNotFoundError) throw new AppError(404, 'not_found', 'Place not found')
    if (err instanceof PlacesBusyError || err instanceof PlacesUnavailableError) {
      console.error(JSON.stringify({ event: 'places_busy', error: String(err) }))
      throw new AppError(503, 'maps_busy', 'Maps are busy, try again')
    }
    throw err
  }
}

async function readBody(c: Context<WorkerEnv>): Promise<Record<string, unknown>> {
  const body = (await c.req.json().catch(() => null)) as Record<string, unknown> | null
  if (!body || typeof body !== 'object')
    throw new AppError(400, 'validation_error', 'JSON body required.')
  return body
}

function optionalText(value: unknown, max: number, field: string): string | undefined {
  if (value == null || value === '') return undefined
  if (typeof value !== 'string' || value.length > max) {
    throw new AppError(400, 'validation_error', `${field} must be at most ${max} characters.`)
  }
  return value
}

placesRoutes.get('/places/nearby', async (c) => {
  const kind = c.req.query('kind')
  if (kind !== 'mosque' && kind !== 'halal') {
    throw new AppError(400, 'validation_error', 'kind must be mosque or halal.')
  }
  const { lat, lon } = readPoint(c)
  const found = await placesCall(() => findNearby(c.env, kind, lat, lon, c.get('user')!.lang))
  const osmIds = found.flatMap((p) => (p.osmId ? [p.osmId] : []))
  const votes = await votesFor(c.env, osmIds)
  const places = found.filter((p) => {
    const v = p.osmId ? votes.get(p.osmId) : undefined
    return !v || !hiddenByVotes(v, kind === 'mosque' ? 'mosque' : 'food')
  })
  const body: NearbyPlacesResponse = { places, suggestUrl: suggestPlaceUrl(c.env) }
  return c.json(body)
})

placesRoutes.get('/places/food', async (c) => {
  const { lat, lon } = readPoint(c)
  return c.json(await placesCall(() => searchAllFood(c.env, lat, lon, c.get('user')!.lang)))
})

placesRoutes.get('/places/detail', async (c) => {
  const source = c.req.query('source')
  const id = c.req.query('id') ?? ''
  if (!(source === 'makan' && MAKAN_ID_RE.test(id)) && !(source === 'osm' && OSM_ID_RE.test(id))) {
    throw new AppError(400, 'validation_error', 'A makan or osm place id is required.')
  }
  const user = c.get('user')!
  return c.json(await placesCall(() => getPlaceDetail(c.env, source, id, user.lang, user.id)))
})

const reportLimit = rateLimitMiddleware({
  bucket: 'places_report',
  limit: 20,
  windowSeconds: 60 * 60,
})

placesRoutes.post('/places/report', reportLimit, async (c) => {
  const body = await readBody(c)
  const placeId = body.placeId
  const issue = body.issue
  if (typeof placeId !== 'string' || !MAKAN_ID_RE.test(placeId)) {
    throw new AppError(400, 'validation_error', 'placeId is required.')
  }
  if (typeof issue !== 'string' || !REPORT_ISSUES.includes(issue as PlaceReportIssue)) {
    throw new AppError(400, 'validation_error', 'issue is not valid.')
  }
  const name = optionalText(body.name, MAX_NAME, 'name')
  if (issue === 'name' && !name?.trim()) {
    throw new AppError(400, 'validation_error', 'The right name is required.')
  }
  const details = optionalText(body.details, MAX_DETAILS, 'details')
  const actor = await makanActor('web', c.get('user')!.id)
  await placesCall(() =>
    reportMakanPlace(c.env, actor, { placeId, issue: issue as PlaceReportIssue, name, details }),
  )
  return c.json({ ok: true }, 202)
})

function readAnswer(value: unknown): HalalAnswer {
  if (value !== 'halal' && value !== 'not_halal') {
    throw new AppError(400, 'validation_error', 'answer must be halal or not_halal.')
  }
  return value
}

placesRoutes.post('/places/confirm', reportLimit, async (c) => {
  const body = await readBody(c)
  const placeId = body.placeId
  if (typeof placeId !== 'string' || !MAKAN_ID_RE.test(placeId)) {
    throw new AppError(400, 'validation_error', 'placeId is required.')
  }
  const answer = readAnswer(body.answer)
  const actor = await makanActor('web', c.get('user')!.id)
  await placesCall(() => confirmMakanPlace(c.env, actor, placeId, answer))
  return c.json({ ok: true }, 202)
})

placesRoutes.post('/places/vote', reportLimit, async (c) => {
  const body = await readBody(c)
  const osmId = body.osmId
  if (typeof osmId !== 'string' || !OSM_ID_RE.test(osmId)) {
    throw new AppError(400, 'validation_error', 'osmId is required.')
  }
  const halal =
    body.halal === undefined || body.halal === null ? body.halal : readAnswer(body.halal)
  if (body.gone !== undefined && typeof body.gone !== 'boolean') {
    throw new AppError(400, 'validation_error', 'gone must be true or false.')
  }
  const vote = {
    ...(halal !== undefined ? { halal: halal as HalalAnswer | null } : {}),
    ...(body.gone !== undefined ? { gone: body.gone as boolean } : {}),
  }
  return c.json(await voteOsm(c.env, c.get('user')!.id, osmId, vote, new Date().toISOString()))
})
