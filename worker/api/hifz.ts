import { Hono } from 'hono'
import * as v from 'valibot'
import { HIFZ_DEFAULT_EASE, scheduleHifzReview } from '@shared/hifz'
import type { HifzPlanItem, HifzPlanResponse } from '@shared/types'
import { requireAuth } from '../auth/middleware'
import { getUserBundle } from '../db/users'
import { resolveUserDates } from '../db/xp'
import type { WorkerEnv } from '../env'
import { AppError } from '../lib/errors'
import { rateLimitMiddleware } from '../lib/rateLimit'
import { parseJsonBody } from '../lib/validate'

const ReviewSchema = v.object({
  grade: v.picklist(['again', 'hard', 'good', 'easy']),
})

interface HifzRow {
  surah: number
  interval_days: number
  ease: number
  due_date: string
  reviews: number
  lapses: number
}

export const hifzRoutes = new Hono<WorkerEnv>()

const authGuard = requireAuth()
const defaultRateLimit = rateLimitMiddleware({
  bucket: 'api_default',
  limit: 60,
  windowSeconds: 60,
})

hifzRoutes.use('/hifz', authGuard, defaultRateLimit)
hifzRoutes.use('/hifz/*', authGuard, defaultRateLimit)

function parseSurahNum(raw: string): number {
  const n = Number(raw)
  if (!Number.isInteger(n) || n < 1 || n > 114) {
    throw new AppError(400, 'validation_error', 'Surah must be 1..114')
  }
  return n
}

function mapHifzRow(row: HifzRow, todayLocalDate: string): HifzPlanItem {
  return {
    surah: row.surah,
    intervalDays: row.interval_days,
    ease: row.ease,
    dueDate: row.due_date,
    reviews: row.reviews,
    lapses: row.lapses,
    due: row.due_date <= todayLocalDate,
  }
}

hifzRoutes.get('/hifz', async (c) => {
  const authUser = c.get('user')!
  const bundle = await getUserBundle(c.env.DB, authUser.id)
  if (!bundle) {
    throw new AppError(401, 'unauthorized', 'Account not found')
  }

  const { dates } = resolveUserDates(c.env, bundle.user.tz, bundle.settings)
  const rows = await c.env.DB.prepare(
    'SELECT surah, interval_days, ease, due_date, reviews, lapses FROM hifz_progress WHERE user_id = ?1 ORDER BY due_date ASC, surah ASC',
  )
    .bind(authUser.id)
    .all<HifzRow>()

  const items = rows.results.map((r) => mapHifzRow(r, dates.localDate))
  const res: HifzPlanResponse = {
    today: dates.localDate,
    items,
    dueCount: items.filter((i) => i.due).length,
  }
  return c.json(res)
})

hifzRoutes.post('/hifz/:surah', async (c) => {
  const authUser = c.get('user')!
  const surah = parseSurahNum(c.req.param('surah'))

  const bundle = await getUserBundle(c.env.DB, authUser.id)
  if (!bundle) {
    throw new AppError(401, 'unauthorized', 'Account not found')
  }
  const { dates } = resolveUserDates(c.env, bundle.user.tz, bundle.settings)
  const nowIso = new Date().toISOString()

  await c.env.DB.prepare(
    `INSERT OR IGNORE INTO hifz_progress (user_id, surah, interval_days, ease, due_date, reviews, lapses, added_at)
     VALUES (?1, ?2, 0, ?3, ?4, 0, 0, ?5)`,
  )
    .bind(authUser.id, surah, HIFZ_DEFAULT_EASE, dates.localDate, nowIso)
    .run()

  const row = await c.env.DB.prepare(
    'SELECT surah, interval_days, ease, due_date, reviews, lapses FROM hifz_progress WHERE user_id = ?1 AND surah = ?2',
  )
    .bind(authUser.id, surah)
    .first<HifzRow>()

  return c.json({ item: mapHifzRow(row!, dates.localDate) })
})

hifzRoutes.post('/hifz/:surah/review', async (c) => {
  const authUser = c.get('user')!
  const surah = parseSurahNum(c.req.param('surah'))
  const body = await parseJsonBody(c, ReviewSchema)

  const bundle = await getUserBundle(c.env.DB, authUser.id)
  if (!bundle) {
    throw new AppError(401, 'unauthorized', 'Account not found')
  }
  const { dates } = resolveUserDates(c.env, bundle.user.tz, bundle.settings)

  const existing = await c.env.DB.prepare(
    'SELECT surah, interval_days, ease, due_date, reviews, lapses FROM hifz_progress WHERE user_id = ?1 AND surah = ?2',
  )
    .bind(authUser.id, surah)
    .first<HifzRow>()

  if (!existing) {
    throw new AppError(404, 'not_found', 'Surah is not in memorisation plan')
  }

  const next = scheduleHifzReview(
    {
      intervalDays: existing.interval_days,
      ease: existing.ease,
      reviews: existing.reviews,
      lapses: existing.lapses,
    },
    body.grade,
    dates.localDate,
  )

  const nowIso = new Date().toISOString()
  await c.env.DB.prepare(
    `UPDATE hifz_progress
     SET interval_days = ?1, ease = ?2, due_date = ?3, reviews = ?4, lapses = ?5, last_reviewed_at = ?6
     WHERE user_id = ?7 AND surah = ?8`,
  )
    .bind(
      next.intervalDays,
      next.ease,
      next.dueDate,
      next.reviews,
      next.lapses,
      nowIso,
      authUser.id,
      surah,
    )
    .run()

  return c.json({
    item: {
      surah,
      intervalDays: next.intervalDays,
      ease: next.ease,
      dueDate: next.dueDate,
      reviews: next.reviews,
      lapses: next.lapses,
      due: next.dueDate <= dates.localDate,
    } satisfies HifzPlanItem,
  })
})

hifzRoutes.delete('/hifz/:surah', async (c) => {
  const authUser = c.get('user')!
  const surah = parseSurahNum(c.req.param('surah'))
  await c.env.DB.prepare('DELETE FROM hifz_progress WHERE user_id = ?1 AND surah = ?2')
    .bind(authUser.id, surah)
    .run()
  return c.body(null, 204)
})
