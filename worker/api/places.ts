// Nearby mosques and halal food (worker/places). Coordinates are rounded and never stored per user.
import { Hono } from 'hono'
import type { NearbyPlacesResponse, PlaceReportIssue } from '@shared/types'
import { requireAuth } from '../auth/middleware'
import type { WorkerEnv } from '../env'
import { AppError } from '../lib/errors'
import { rateLimitMiddleware } from '../lib/rateLimit'
import { findNearby, PlacesUnavailableError, suggestPlaceUrl } from '../places'
import { makanConfigured, reportMakanPlace } from '../places/makan'

const REPORT_ISSUES: readonly PlaceReportIssue[] = ['halal', 'closed', 'location', 'other']
const MAX_DETAILS = 500

export const placesRoutes = new Hono<WorkerEnv>()

placesRoutes.use(
  '/places/*',
  requireAuth(),
  rateLimitMiddleware({ bucket: 'places', limit: 20, windowSeconds: 60 }),
)

placesRoutes.get('/places/nearby', async (c) => {
  const kind = c.req.query('kind')
  const lat = Number(c.req.query('lat'))
  const lon = Number(c.req.query('lon'))
  if (kind !== 'mosque' && kind !== 'halal') {
    throw new AppError(400, 'validation_error', 'kind must be mosque or halal.')
  }
  if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) {
    throw new AppError(400, 'validation_error', 'Valid lat and lon are required.')
  }
  try {
    const body: NearbyPlacesResponse = {
      places: await findNearby(c.env, kind, lat, lon, c.get('user')!.lang),
      suggestUrl: suggestPlaceUrl(c.env),
    }
    return c.json(body)
  } catch (err) {
    if (err instanceof PlacesUnavailableError) {
      throw new AppError(503, 'maps_busy', 'Maps are busy, try again')
    }
    throw err
  }
})

placesRoutes.post(
  '/places/report',
  rateLimitMiddleware({ bucket: 'places_report', limit: 10, windowSeconds: 60 * 60 }),
  async (c) => {
    const body = (await c.req.json().catch(() => null)) as Record<string, unknown> | null
    const placeId = body?.placeId
    const issue = body?.issue
    const details = body?.details
    if (typeof placeId !== 'string' || !/^[A-Za-z0-9_-]{1,120}$/.test(placeId)) {
      throw new AppError(400, 'validation_error', 'placeId is required.')
    }
    if (typeof issue !== 'string' || !REPORT_ISSUES.includes(issue as PlaceReportIssue)) {
      throw new AppError(400, 'validation_error', 'issue is not valid.')
    }
    if (details != null && (typeof details !== 'string' || details.length > MAX_DETAILS)) {
      throw new AppError(
        400,
        'validation_error',
        `details must be at most ${MAX_DETAILS} characters.`,
      )
    }
    if (!makanConfigured(c.env)) {
      throw new AppError(503, 'maps_busy', 'Reports are not available right now.')
    }
    try {
      await reportMakanPlace(c.env, c.get('user')!.id, {
        placeId,
        issue: issue as PlaceReportIssue,
        details: details ?? undefined,
      })
    } catch (error) {
      console.error(JSON.stringify({ event: 'makan_report_failed', error: String(error) }))
      throw new AppError(503, 'maps_busy', 'Reports are not available right now.')
    }
    // Makan's reviewers decide; a hidden place leaves the list when its 6 h cache entry expires.
    return c.json({ ok: true }, 202)
  },
)
