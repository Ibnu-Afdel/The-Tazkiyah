import { Hono } from 'hono'
import * as v from 'valibot'
import { normalizeActivity } from '@shared/quranActivity'
import type { QuranSyncStatus } from '@shared/types'
import { requireAuth } from '../auth/middleware'
import type { WorkerEnv } from '../env'
import { AppError } from '../lib/errors'
import { rateLimitMiddleware } from '../lib/rateLimit'
import { parseJsonBody } from '../lib/validate'
import { loadQuranLink, quranStreakDays, reportQuranActivity } from '../services/quranSync'

const ActivitySchema = v.object({
  surah: v.pipe(v.number(), v.integer()),
  from: v.pipe(v.number(), v.integer()),
  to: v.pipe(v.number(), v.integer()),
  seconds: v.number(),
})

export const quranRoutes = new Hono<WorkerEnv>()

quranRoutes.use(
  '/quran/*',
  requireAuth(),
  rateLimitMiddleware({ bucket: 'quran_sync', limit: 30, windowSeconds: 60 }),
)

quranRoutes.post('/quran/activity', async (c) => {
  const user = c.get('user')!
  const body = await parseJsonBody(c, ActivitySchema)
  const activity = normalizeActivity(body)
  if (!activity) throw new AppError(400, 'invalid_range', 'Those ayahs are not in that surah')
  let synced = false
  try {
    synced = await reportQuranActivity(c.env, user, activity)
  } catch (err) {
    console.error('quran_sync_error', err instanceof Error ? err.message : 'unknown')
  }
  return c.json({ synced })
})

quranRoutes.get('/quran/status', async (c) => {
  const user = c.get('user')!
  const link = await loadQuranLink(c.env.DB, user.id)
  const body: QuranSyncStatus = link
    ? {
        linked: true,
        lastSyncAt: link.last_sync_at,
        streakDays: await quranStreakDays(c.env, link, user.tz),
      }
    : { linked: false, lastSyncAt: null, streakDays: null }
  return c.json(body)
})
