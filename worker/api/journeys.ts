import { Hono } from 'hono'
import * as v from 'valibot'
import { activeJourney, isJourneyId, upcomingJourney } from '@shared/journeys'
import type { JourneyStateResponse } from '@shared/types'
import { requireAuth } from '../auth/middleware'
import { getUserBundle } from '../db/users'
import { resolveUserDates } from '../db/xp'
import type { AppContext, WorkerEnv } from '../env'
import { AppError } from '../lib/errors'
import { rateLimitMiddleware } from '../lib/rateLimit'
import { parseJsonBody } from '../lib/validate'

const DaySchema = v.object({ done: v.boolean() })

export const journeyRoutes = new Hono<WorkerEnv>()

const guard = [
  requireAuth(),
  rateLimitMiddleware({ bucket: 'api_default', limit: 60, windowSeconds: 60 }),
] as const
journeyRoutes.use('/journeys', ...guard)
journeyRoutes.use('/journeys/*', ...guard)

async function userHijri(c: AppContext) {
  const user = c.get('user')!
  const bundle = await getUserBundle(c.env.DB, user.id)
  if (!bundle) throw new AppError(401, 'unauthorized', 'Account not found')
  return {
    userId: user.id,
    hijri: resolveUserDates(c.env, bundle.user.tz, bundle.settings).dates.hijri,
  }
}

async function journeyState(
  db: D1Database,
  userId: number,
  hijri: { year: number; month: number; day: number },
): Promise<JourneyStateResponse> {
  const active = activeJourney(hijri)
  if (!active) {
    const next = upcomingJourney(hijri)
    return {
      active: null,
      upcoming: next ? { id: next.def.id, startsInDays: next.startsInDays } : null,
    }
  }
  const rows = await db
    .prepare(
      'SELECT day FROM journey_days WHERE user_id = ?1 AND journey_id = ?2 AND hijri_year = ?3 ORDER BY day',
    )
    .bind(userId, active.def.id, active.hijriYear)
    .all<{ day: number }>()
  return {
    active: {
      id: active.def.id,
      hijriYear: active.hijriYear,
      day: active.day,
      days: active.def.days,
      doneDays: rows.results.map((r) => r.day),
    },
    upcoming: null,
  }
}

journeyRoutes.get('/journeys', async (c) => {
  const { userId, hijri } = await userHijri(c)
  return c.json(await journeyState(c.env.DB, userId, hijri))
})

journeyRoutes.put('/journeys/:id/days/:day', async (c) => {
  const id = c.req.param('id')
  const day = Number(c.req.param('day'))
  if (!isJourneyId(id) || !Number.isInteger(day)) {
    throw new AppError(404, 'journey_not_found', 'Journey not found')
  }
  const body = await parseJsonBody(c, DaySchema)
  const { userId, hijri } = await userHijri(c)
  const active = activeJourney(hijri)
  if (!active || active.def.id !== id) {
    throw new AppError(409, 'journey_not_active', 'This journey is not running today')
  }
  if (day < 1 || day > active.day) {
    throw new AppError(400, 'journey_day_locked', 'That day has not come yet')
  }
  const stmt = body.done
    ? c.env.DB.prepare(
        `INSERT OR IGNORE INTO journey_days (user_id, journey_id, hijri_year, day, done_at)
         VALUES (?1, ?2, ?3, ?4, ?5)`,
      ).bind(userId, id, active.hijriYear, day, new Date().toISOString())
    : c.env.DB.prepare(
        'DELETE FROM journey_days WHERE user_id = ?1 AND journey_id = ?2 AND hijri_year = ?3 AND day = ?4',
      ).bind(userId, id, active.hijriYear, day)
  await stmt.run()
  return c.json(await journeyState(c.env.DB, userId, hijri))
})
