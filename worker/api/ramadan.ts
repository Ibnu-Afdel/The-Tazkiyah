import { Hono } from 'hono'
import * as v from 'valibot'
import { DEFAULT_KHATM_TARGET_DAY, TOTAL_MUSHAF_PAGES, calculateKhatmProgress } from '@shared/khatm'
import type { FastingStatus, RamadanDayEntry, RamadanHubResponse } from '@shared/types'
import { requireAuth } from '../auth/middleware'
import { getUserBundle } from '../db/users'
import { resolveUserDates } from '../db/xp'
import type { WorkerEnv } from '../env'
import { AppError } from '../lib/errors'
import { rateLimitMiddleware } from '../lib/rateLimit'
import { parseJsonBody } from '../lib/validate'

const UpdateDaySchema = v.object({
  status: v.optional(v.nullable(v.picklist(['fasted', 'excused', 'missed']))),
  qiyam: v.optional(v.boolean()),
})

const UpdateKhatmSchema = v.object({
  pagesRead: v.optional(
    v.pipe(v.number(), v.integer(), v.minValue(0), v.maxValue(TOTAL_MUSHAF_PAGES)),
  ),
  targetDay: v.optional(v.pipe(v.number(), v.integer(), v.minValue(1), v.maxValue(30))),
})

const UpdateQadaSchema = v.object({
  owed: v.optional(v.pipe(v.number(), v.integer(), v.minValue(0), v.maxValue(365))),
  done: v.optional(v.pipe(v.number(), v.integer(), v.minValue(0), v.maxValue(365))),
})

export const ramadanRoutes = new Hono<WorkerEnv>()

const authGuard = requireAuth()
const defaultRateLimit = rateLimitMiddleware({
  bucket: 'api_default',
  limit: 60,
  windowSeconds: 60,
})

ramadanRoutes.use('/ramadan', authGuard, defaultRateLimit)
ramadanRoutes.use('/ramadan/*', authGuard, defaultRateLimit)
ramadanRoutes.use('/qada', authGuard, defaultRateLimit)

function computeRamadanWindow(hijri: { year: number; month: number; day: number }): {
  hijriYear: number
  isRamadan: boolean
  day: number
  maxLogDay: number
} {
  const isRamadan = hijri.month === 9
  const day = isRamadan ? Math.max(1, Math.min(30, hijri.day)) : hijri.month > 9 ? 30 : 0
  const maxLogDay = isRamadan ? day : hijri.month > 9 ? 30 : 0
  return { hijriYear: hijri.year, isRamadan, day, maxLogDay }
}

ramadanRoutes.get('/ramadan', async (c) => {
  const authUser = c.get('user')!
  const bundle = await getUserBundle(c.env.DB, authUser.id)
  if (!bundle) {
    throw new AppError(401, 'unauthorized', 'Account not found')
  }

  const { dates } = resolveUserDates(c.env, bundle.user.tz, bundle.settings)
  const { hijriYear, isRamadan, day, maxLogDay } = computeRamadanWindow(dates.hijri)

  const [logRows, khatmRow, qadaRow] = await Promise.all([
    c.env.DB.prepare(
      'SELECT day, status, qiyam FROM ramadan_log WHERE user_id = ?1 AND hijri_year = ?2 ORDER BY day ASC',
    )
      .bind(authUser.id, hijriYear)
      .all<{ day: number; status: FastingStatus | null; qiyam: number }>(),
    c.env.DB.prepare(
      'SELECT target_day, pages_read FROM khatm WHERE user_id = ?1 AND hijri_year = ?2',
    )
      .bind(authUser.id, hijriYear)
      .first<{ target_day: number; pages_read: number }>(),
    c.env.DB.prepare('SELECT owed, done FROM qada WHERE user_id = ?1')
      .bind(authUser.id)
      .first<{ owed: number; done: number }>(),
  ])

  const rowMap = new Map<number, { status: FastingStatus | null; qiyam: boolean }>()
  for (const row of logRows.results) {
    rowMap.set(row.day, { status: row.status ?? null, qiyam: Boolean(row.qiyam) })
  }

  const days: RamadanDayEntry[] = Array.from({ length: 30 }, (_, i) => {
    const d = i + 1
    const saved = rowMap.get(d)
    return {
      day: d,
      status: saved?.status ?? null,
      qiyam: saved?.qiyam ?? false,
    }
  })

  const khatm = calculateKhatmProgress({
    targetDay: khatmRow?.target_day ?? DEFAULT_KHATM_TARGET_DAY,
    pagesRead: khatmRow?.pages_read ?? 0,
    currentRamadanDay: Math.max(1, day),
  })

  const response: RamadanHubResponse = {
    hijriYear,
    day,
    maxLogDay,
    isRamadan,
    days,
    khatm,
    qada: {
      owed: qadaRow?.owed ?? 0,
      done: qadaRow?.done ?? 0,
    },
  }

  return c.json(response)
})

ramadanRoutes.put('/ramadan/day/:day', async (c) => {
  const authUser = c.get('user')!
  const rawDay = c.req.param('day')
  const dayNum = Number(rawDay)
  if (!Number.isInteger(dayNum) || dayNum < 1 || dayNum > 30) {
    throw new AppError(400, 'validation_error', 'Day must be an integer between 1 and 30')
  }

  const body = await parseJsonBody(c, UpdateDaySchema)
  if (body.status === undefined && body.qiyam === undefined) {
    throw new AppError(400, 'validation_error', 'Provide status or qiyam to update')
  }

  const bundle = await getUserBundle(c.env.DB, authUser.id)
  if (!bundle) {
    throw new AppError(401, 'unauthorized', 'Account not found')
  }

  const { dates } = resolveUserDates(c.env, bundle.user.tz, bundle.settings)
  const { hijriYear, maxLogDay } = computeRamadanWindow(dates.hijri)

  if (dayNum > maxLogDay) {
    throw new AppError(400, 'day_in_future', 'Cannot log a Ramadan day ahead of today')
  }

  const existing = await c.env.DB.prepare(
    'SELECT status, qiyam FROM ramadan_log WHERE user_id = ?1 AND hijri_year = ?2 AND day = ?3',
  )
    .bind(authUser.id, hijriYear, dayNum)
    .first<{ status: FastingStatus | null; qiyam: number }>()

  const prevStatus: FastingStatus | null = existing?.status ?? null
  const nextStatus: FastingStatus | null = body.status !== undefined ? body.status : prevStatus
  const nextQiyam = body.qiyam !== undefined ? (body.qiyam ? 1 : 0) : (existing?.qiyam ?? 0)

  const wasOwed = prevStatus === 'excused' || prevStatus === 'missed'
  const isOwed = nextStatus === 'excused' || nextStatus === 'missed'
  const owedDelta = (isOwed ? 1 : 0) - (wasOwed ? 1 : 0)

  const statements = [
    c.env.DB.prepare(
      `INSERT INTO ramadan_log (user_id, hijri_year, day, status, qiyam)
       VALUES (?1, ?2, ?3, ?4, ?5)
       ON CONFLICT(user_id, hijri_year, day) DO UPDATE SET
         status = excluded.status,
         qiyam = excluded.qiyam`,
    ).bind(authUser.id, hijriYear, dayNum, nextStatus, nextQiyam),
  ]

  if (owedDelta > 0) {
    statements.push(
      c.env.DB.prepare(
        `INSERT INTO qada (user_id, owed, done)
         VALUES (?1, ?2, 0)
         ON CONFLICT(user_id) DO UPDATE SET owed = owed + ?2`,
      ).bind(authUser.id, owedDelta),
    )
  } else if (owedDelta < 0) {
    statements.push(
      c.env.DB.prepare(
        `INSERT INTO qada (user_id, owed, done)
         VALUES (?1, 0, 0)
         ON CONFLICT(user_id) DO UPDATE SET owed = MAX(0, owed + ?2)`,
      ).bind(authUser.id, owedDelta),
    )
  }

  await c.env.DB.batch(statements)

  const qadaRow = await c.env.DB.prepare('SELECT owed, done FROM qada WHERE user_id = ?1')
    .bind(authUser.id)
    .first<{ owed: number; done: number }>()

  return c.json({
    day: {
      day: dayNum,
      status: nextStatus,
      qiyam: Boolean(nextQiyam),
    },
    qada: {
      owed: qadaRow?.owed ?? 0,
      done: qadaRow?.done ?? 0,
    },
  })
})

ramadanRoutes.put('/ramadan/khatm', async (c) => {
  const authUser = c.get('user')!
  const body = await parseJsonBody(c, UpdateKhatmSchema)
  if (body.pagesRead === undefined && body.targetDay === undefined) {
    throw new AppError(400, 'validation_error', 'Provide pagesRead or targetDay to update')
  }

  const bundle = await getUserBundle(c.env.DB, authUser.id)
  if (!bundle) {
    throw new AppError(401, 'unauthorized', 'Account not found')
  }

  const { dates } = resolveUserDates(c.env, bundle.user.tz, bundle.settings)
  const { hijriYear, day } = computeRamadanWindow(dates.hijri)

  const existing = await c.env.DB.prepare(
    'SELECT target_day, pages_read FROM khatm WHERE user_id = ?1 AND hijri_year = ?2',
  )
    .bind(authUser.id, hijriYear)
    .first<{ target_day: number; pages_read: number }>()

  const targetDay = body.targetDay ?? existing?.target_day ?? DEFAULT_KHATM_TARGET_DAY
  const pagesRead = body.pagesRead ?? existing?.pages_read ?? 0
  const nowIso = new Date().toISOString()

  await c.env.DB.prepare(
    `INSERT INTO khatm (user_id, hijri_year, target_day, pages_read, updated_at)
     VALUES (?1, ?2, ?3, ?4, ?5)
     ON CONFLICT(user_id, hijri_year) DO UPDATE SET
       target_day = excluded.target_day,
       pages_read = excluded.pages_read,
       updated_at = excluded.updated_at`,
  )
    .bind(authUser.id, hijriYear, targetDay, pagesRead, nowIso)
    .run()

  return c.json({
    khatm: calculateKhatmProgress({
      targetDay,
      pagesRead,
      currentRamadanDay: Math.max(1, day),
    }),
  })
})

ramadanRoutes.get('/qada', async (c) => {
  const authUser = c.get('user')!
  const row = await c.env.DB.prepare('SELECT owed, done FROM qada WHERE user_id = ?1')
    .bind(authUser.id)
    .first<{ owed: number; done: number }>()
  return c.json({
    owed: row?.owed ?? 0,
    done: row?.done ?? 0,
  })
})

ramadanRoutes.put('/qada', async (c) => {
  const authUser = c.get('user')!
  const body = await parseJsonBody(c, UpdateQadaSchema)
  if (body.owed === undefined && body.done === undefined) {
    throw new AppError(400, 'validation_error', 'Provide owed or done to update')
  }

  const existing = await c.env.DB.prepare('SELECT owed, done FROM qada WHERE user_id = ?1')
    .bind(authUser.id)
    .first<{ owed: number; done: number }>()

  const nextOwed = body.owed ?? existing?.owed ?? 0
  const rawDone = body.done ?? existing?.done ?? 0
  const nextDone = Math.min(nextOwed, rawDone)

  await c.env.DB.prepare(
    `INSERT INTO qada (user_id, owed, done)
     VALUES (?1, ?2, ?3)
     ON CONFLICT(user_id) DO UPDATE SET
       owed = excluded.owed,
       done = excluded.done`,
  )
    .bind(authUser.id, nextOwed, nextDone)
    .run()

  return c.json({ owed: nextOwed, done: nextDone })
})
