// Nearby mosques and halal food (worker/places). Coordinates are rounded and never stored per user.
import { Hono } from 'hono'
import type { NearbyPlacesResponse } from '@shared/types'
import { requireAuth } from '../auth/middleware'
import type { WorkerEnv } from '../env'
import { AppError } from '../lib/errors'
import { rateLimitMiddleware } from '../lib/rateLimit'
import { findNearby, PlacesUnavailableError, suggestPlaceUrl } from '../places'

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
