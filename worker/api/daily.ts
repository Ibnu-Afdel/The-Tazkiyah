import { Hono } from 'hono'
import * as v from 'valibot'
import { CHECKIN_HABITS } from '@shared/constants'
import { computeCheckinXp } from '@shared/xp'
import { requireAuth } from '../auth/middleware'
import { getUserBundle } from '../db/users'
import {
  getDayLog,
  grantXpBatch,
  performRestDay,
  resolveUserDates,
  settleUserStreak,
} from '../db/xp'
import type { WorkerEnv } from '../env'
import { AppError } from '../lib/errors'
import { rateLimitMiddleware } from '../lib/rateLimit'
import { parseJsonBody } from '../lib/validate'

const CheckinSchema = v.object({
  habits: v.array(v.picklist([...CHECKIN_HABITS])),
})

export const dailyRoutes = new Hono<WorkerEnv>()

const authGuard = requireAuth()
const defaultRateLimit = rateLimitMiddleware({
  bucket: 'api_default',
  limit: 60,
  windowSeconds: 60,
})

dailyRoutes.use('/checkin', authGuard, defaultRateLimit)
dailyRoutes.use('/streak/rest-day', authGuard, defaultRateLimit)

dailyRoutes.post('/checkin', async (c) => {
  const authUser = c.get('user')!
  const body = await parseJsonBody(c, CheckinSchema)

  const bundle = await getUserBundle(c.env.DB, authUser.id)
  if (!bundle) {
    throw new AppError(401, 'unauthorized', 'Account not found')
  }

  const { dates, hijriPeriod, settings } = resolveUserDates(c.env, bundle.user.tz, bundle.settings)

  const settled = await settleUserStreak(
    c.env.DB,
    authUser.id,
    bundle.stats,
    settings.dailyGoal,
    dates.localDate,
    hijriPeriod,
  )

  const uniqueHabits = [...new Set(body.habits)]
  const checkinJson = JSON.stringify(uniqueHabits)

  // Atomic claim: only succeeds if checkin is NULL today
  const claim = await c.env.DB.prepare(
    `INSERT INTO day_log (user_id, local_date, xp, league_xp, status, checkin)
     VALUES (?1, ?2, 0, 0, 'open', ?3)
     ON CONFLICT(user_id, local_date) DO UPDATE SET checkin = excluded.checkin
     WHERE day_log.checkin IS NULL`,
  )
    .bind(authUser.id, dates.localDate, checkinJson)
    .run()

  if ((claim.meta?.changes ?? 0) === 0) {
    throw new AppError(409, 'already_checked_in', 'Already checked in today')
  }

  const dayLog = await getDayLog(c.env.DB, authUser.id, dates.localDate)
  const { xp, breakdown } = computeCheckinXp()

  const result = await grantXpBatch(c.env.DB, {
    userId: authUser.id,
    statsRow: settled.statsRow,
    dailyGoal: settings.dailyGoal,
    todayLocalDate: dates.localDate,
    dayLog,
    earnedXp: xp,
    breakdown,
  })

  return c.json(result)
})

dailyRoutes.post('/streak/rest-day', async (c) => {
  const authUser = c.get('user')!
  const bundle = await getUserBundle(c.env.DB, authUser.id)
  if (!bundle) {
    throw new AppError(401, 'unauthorized', 'Account not found')
  }

  const { dates, hijriPeriod, settings } = resolveUserDates(c.env, bundle.user.tz, bundle.settings)

  const settled = await settleUserStreak(
    c.env.DB,
    authUser.id,
    bundle.stats,
    settings.dailyGoal,
    dates.localDate,
    hijriPeriod,
  )

  const dayLog = await getDayLog(c.env.DB, authUser.id, dates.localDate)
  const res = await performRestDay(
    c.env.DB,
    authUser.id,
    settled.statsRow,
    dates.localDate,
    hijriPeriod,
    dayLog,
  )

  if (!res.ok) {
    const messages: Record<typeof res.code, string> = {
      already_met: 'Today is already met',
      already_rest: 'Today is already marked as a rest day',
      no_rest_days_left: 'No rest days remaining this Hijri month',
    }
    throw new AppError(409, res.code, messages[res.code])
  }

  return c.json({
    status: res.status,
    restUsed: res.restUsed,
    restRemaining: res.restRemaining,
    streak: res.streak,
  })
})
