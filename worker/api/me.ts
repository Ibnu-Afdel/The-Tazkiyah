import { checkinComplete, parseCheckin } from '@shared/checkin'
import { Hono } from 'hono'
import * as v from 'valibot'
import { isValidNickname, normalizeNickname } from '@shared/alias'
import { evaluateUserBadges } from '@shared/badges'
import { addDaysToGregorian, formatLocalDate, parseLocalDate } from '@shared/calendar'
import type {
  DayStatus,
  HeatmapDayItem,
  SessionResponse,
  StatsHeatmapResponse,
} from '@shared/types'
import versionJson from '../../content/version.json'
import { requireAuth } from '../auth/middleware'
import { prepareCircleDeleteCleanup } from '../db/circles'
import { countUnseenIftarUpdates } from '../db/iftars'
import { computeUtcMinuteForLocalHour } from '../jobs/push'
import {
  getUserBundle,
  mapSettingsRow,
  mapStatsRow,
  mapUserRow,
  normalizeTimeZone,
} from '../db/users'
import { getDayLog, resolveUserDates, settleUserStreak } from '../db/xp'
import type { WorkerEnv } from '../env'
import { AppError } from '../lib/errors'
import { rateLimitMiddleware } from '../lib/rateLimit'
import { parseJsonBody } from '../lib/validate'

const SessionSchema = v.object({
  tz: v.string(),
  lang: v.optional(v.picklist(['en', 'am', 'ar'])),
})

const PatchMeSchema = v.object({
  lang: v.optional(v.picklist(['en', 'am', 'ar'])),
  name_mode: v.optional(v.picklist(['alias', 'nickname', 'quran'])),
  nickname: v.optional(v.nullable(v.string())),
  seeker_kind: v.optional(v.nullable(v.picklist(['brother', 'sister']))),
  onboarded: v.optional(v.boolean()),
})

const PutSettingsSchema = v.object({
  daily_goal: v.optional(v.picklist([20, 30, 50])),
  appearance: v.optional(v.picklist(['light', 'dark', 'auto'])),
  hijri_adjust: v.optional(v.picklist([-1, 0, 1])),
  prayer_lat: v.optional(v.nullable(v.pipe(v.number(), v.minValue(-90), v.maxValue(90)))),
  prayer_lon: v.optional(v.nullable(v.pipe(v.number(), v.minValue(-180), v.maxValue(180)))),
  prayer_city: v.optional(v.nullable(v.pipe(v.string(), v.maxLength(80)))),
  prayer_method: v.optional(v.picklist(['MWL', 'UQ', 'EGY', 'KHI', 'ISNA'])),
  asr_method: v.optional(v.picklist(['standard', 'hanafi'])),
  show_ethiopian: v.optional(v.boolean()),
  reminder_hour: v.optional(
    v.nullable(v.pipe(v.number(), v.integer(), v.minValue(6), v.maxValue(21))),
  ),
  streak_nudge: v.optional(v.boolean()),
  ramadan_preview_day: v.optional(
    v.nullable(v.pipe(v.number(), v.integer(), v.minValue(1), v.maxValue(30))),
  ),
})

export const meRoutes = new Hono<WorkerEnv>()

const authGuard = requireAuth()
const defaultRateLimit = rateLimitMiddleware({
  bucket: 'api_default',
  limit: 60,
  windowSeconds: 60,
})

meRoutes.use('/session', authGuard, defaultRateLimit)
meRoutes.use('/me', authGuard, defaultRateLimit)
meRoutes.use('/settings', authGuard, defaultRateLimit)
meRoutes.use('/stats/*', authGuard, defaultRateLimit)

meRoutes.post('/session', async (c) => {
  const authUser = c.get('user')!
  const body = await parseJsonBody(c, SessionSchema)
  const tz = normalizeTimeZone(body.tz)
  const nowIso = new Date().toISOString()

  if (body.lang && body.lang !== authUser.lang) {
    await c.env.DB.prepare('UPDATE users SET tz = ?1, lang = ?2, last_seen_at = ?3 WHERE id = ?4')
      .bind(tz, body.lang, nowIso, authUser.id)
      .run()
  } else if (tz !== authUser.tz) {
    await c.env.DB.prepare('UPDATE users SET tz = ?1, last_seen_at = ?2 WHERE id = ?3')
      .bind(tz, nowIso, authUser.id)
      .run()
  }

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
  const stats = mapStatsRow(settled.statsRow)
  const dayLog = await getDayLog(c.env.DB, authUser.id, dates.localDate)

  const isDemoPreview = c.env.DEMO_MODE === '1' && settings.ramadanPreviewDay !== null
  const unseenIftarUpdates = await countUnseenIftarUpdates(
    c.env.DB,
    c.env.KV,
    authUser.id,
    isDemoPreview,
  )

  const checkinHabits = parseCheckin(dayLog?.checkin)
  const response: SessionResponse = {
    user: mapUserRow(bundle.user, bundle.quranName),
    settings,
    stats,
    today: {
      localDate: dates.localDate,
      xp: dayLog?.xp ?? 0,
      goal: settings.dailyGoal,
      status: dayLog?.status ?? 'open',
      checkinDone: checkinComplete(checkinHabits),
      checkinHabits,
    },
    dates,
    contentVersion: versionJson.version,
    flags: {
      learnMore: Boolean(c.env.QAF_API_KEY),
      quranId: Boolean(c.env.QF_CLIENT_ID),
      push: Boolean(c.env.VAPID_PUBLIC_KEY && c.env.VAPID_PRIVATE_KEY),
      demo: c.env.DEMO_MODE === '1',
    },
    vapidPublicKey: c.env.VAPID_PUBLIC_KEY || null,
    unseenIftarUpdates,
    streakEvent: settled.event,
  }

  return c.json(response)
})

meRoutes.patch('/me', async (c) => {
  const authUser = c.get('user')!
  const body = await parseJsonBody(c, PatchMeSchema)

  const current = await getUserBundle(c.env.DB, authUser.id)
  if (!current) {
    throw new AppError(404, 'user_not_found', 'User not found')
  }

  let nextNickname = current.user.nickname
  if (body.nickname !== undefined) {
    if (body.nickname === null || body.nickname.trim() === '') {
      nextNickname = null
    } else {
      const cleaned = normalizeNickname(body.nickname)
      if (!isValidNickname(cleaned)) {
        throw new AppError(400, 'invalid_nickname', 'Nickname must be 3-20 safe characters')
      }
      nextNickname = cleaned
    }
  }

  const nextLang = body.lang ?? current.user.lang
  const nextNameMode = body.name_mode ?? current.user.name_mode
  const nextSeekerKind =
    body.seeker_kind !== undefined ? body.seeker_kind : current.user.seeker_kind
  const nextOnboarded =
    body.onboarded !== undefined ? (body.onboarded ? 1 : 0) : current.user.onboarded

  if (nextNameMode === 'nickname' && !nextNickname) {
    throw new AppError(400, 'nickname_required', 'A valid nickname is required for nickname mode')
  }
  if (nextNameMode === 'quran' && !current.quranName) {
    throw new AppError(400, 'quran_not_linked', 'Connect Quran.com before selecting this mode')
  }

  await c.env.DB.prepare(
    `UPDATE users
     SET lang = ?1, name_mode = ?2, nickname = ?3, seeker_kind = ?4, onboarded = ?5
     WHERE id = ?6`,
  )
    .bind(nextLang, nextNameMode, nextNickname, nextSeekerKind, nextOnboarded, authUser.id)
    .run()

  const updated = await getUserBundle(c.env.DB, authUser.id)
  return c.json({ user: mapUserRow(updated!.user, updated!.quranName) })
})

meRoutes.put('/settings', async (c) => {
  const authUser = c.get('user')!
  const body = await parseJsonBody(c, PutSettingsSchema)

  const current = await getUserBundle(c.env.DB, authUser.id)
  if (!current) {
    throw new AppError(404, 'user_not_found', 'User not found')
  }

  if (body.ramadan_preview_day !== undefined && c.env.DEMO_MODE !== '1') {
    throw new AppError(403, 'demo_disabled', 'Ramadan preview is only available in demo mode')
  }

  const s = current.settings
  const round2 = (n: number | null | undefined) =>
    n === null || n === undefined ? null : Math.round(n * 100) / 100

  const nextGoal = body.daily_goal ?? s.daily_goal
  const nextAppearance = body.appearance ?? s.appearance
  const nextHijriAdjust = body.hijri_adjust ?? s.hijri_adjust
  const nextLat = body.prayer_lat !== undefined ? round2(body.prayer_lat) : s.prayer_lat
  const nextLon = body.prayer_lon !== undefined ? round2(body.prayer_lon) : s.prayer_lon
  const nextCity = body.prayer_city !== undefined ? body.prayer_city : s.prayer_city
  const nextMethod = body.prayer_method ?? s.prayer_method
  const nextAsr = body.asr_method ?? s.asr_method
  const nextEthiopian =
    body.show_ethiopian !== undefined ? (body.show_ethiopian ? 1 : 0) : s.show_ethiopian
  const nextReminderHour = body.reminder_hour !== undefined ? body.reminder_hour : s.reminder_hour
  const nextStreakNudge =
    body.streak_nudge !== undefined ? (body.streak_nudge ? 1 : 0) : s.streak_nudge
  const nextPreviewDay =
    body.ramadan_preview_day !== undefined ? body.ramadan_preview_day : s.ramadan_preview_day

  await c.env.DB.prepare(
    `UPDATE settings
     SET daily_goal = ?1, appearance = ?2, hijri_adjust = ?3,
         prayer_lat = ?4, prayer_lon = ?5, prayer_city = ?6,
         prayer_method = ?7, asr_method = ?8, show_ethiopian = ?9,
         reminder_hour = ?10, streak_nudge = ?11, ramadan_preview_day = ?12
     WHERE user_id = ?13`,
  )
    .bind(
      nextGoal,
      nextAppearance,
      nextHijriAdjust,
      nextLat,
      nextLon,
      nextCity,
      nextMethod,
      nextAsr,
      nextEthiopian,
      nextReminderHour,
      nextStreakNudge,
      nextPreviewDay,
      authUser.id,
    )
    .run()

  if (body.reminder_hour !== undefined) {
    const notifyMinuteUtc = computeUtcMinuteForLocalHour(current.user.tz, nextReminderHour)
    await c.env.DB.prepare(
      'UPDATE push_subscriptions SET notify_minute_utc = ?1 WHERE user_id = ?2',
    )
      .bind(notifyMinuteUtc, authUser.id)
      .run()
  }

  const updated = await getUserBundle(c.env.DB, authUser.id)
  return c.json({ settings: mapSettingsRow(updated!.settings) })
})

meRoutes.delete('/me', async (c) => {
  const authUser = c.get('user')!
  const nowIso = new Date().toISOString()

  // Cancel open hosted iftars and notify guests; free seats from any accepted guest requests
  const [acceptedRows, circleCleanup] = await Promise.all([
    c.env.DB.prepare(
      "SELECT iftar_id, people FROM iftar_requests WHERE guest_id = ?1 AND status = 'accepted'",
    )
      .bind(authUser.id)
      .all<{ iftar_id: number; people: number }>(),
    prepareCircleDeleteCleanup(c.env.DB, authUser.id),
  ])

  const cleanupStmts = [
    ...circleCleanup,
    c.env.DB.prepare(
      `UPDATE iftar_requests
       SET status = 'cancelled', seen_by_guest = 0, updated_at = ?1
       WHERE iftar_id IN (SELECT id FROM iftars WHERE host_id = ?2 AND status = 'open')
         AND status IN ('pending', 'accepted')`,
    ).bind(nowIso, authUser.id),
    c.env.DB.prepare(
      "UPDATE iftars SET status = 'cancelled' WHERE host_id = ?1 AND status = 'open'",
    ).bind(authUser.id),
    ...acceptedRows.results.map((r) =>
      c.env.DB.prepare(
        'UPDATE iftars SET seats_taken = MAX(0, seats_taken - ?1) WHERE id = ?2',
      ).bind(r.people, r.iftar_id),
    ),
    c.env.DB.prepare('DELETE FROM users WHERE id = ?1').bind(authUser.id),
  ]

  await c.env.DB.batch(cleanupStmts)
  return c.body(null, 204)
})

meRoutes.get('/stats/heatmap', async (c) => {
  const authUser = c.get('user')!
  const rawWeeks = Number(c.req.query('weeks') ?? '13')
  const weeks = Number.isInteger(rawWeeks) ? Math.max(1, Math.min(26, rawWeeks)) : 13

  const bundle = await getUserBundle(c.env.DB, authUser.id)
  if (!bundle) {
    throw new AppError(404, 'user_not_found', 'Account not found')
  }

  const { dates } = resolveUserDates(c.env, bundle.user.tz, bundle.settings)
  const endDate = dates.localDate
  const totalDays = weeks * 7
  const startDate = formatLocalDate(addDaysToGregorian(parseLocalDate(endDate), -(totalDays - 1)))

  const [logsRes, lessonCountRow, hifzCountRow, journeyRows] = await Promise.all([
    c.env.DB.prepare(
      `SELECT local_date, xp, status
       FROM day_log
       WHERE user_id = ?1 AND local_date BETWEEN ?2 AND ?3`,
    )
      .bind(authUser.id, startDate, endDate)
      .all<{ local_date: string; xp: number; status: DayStatus }>(),
    c.env.DB.prepare('SELECT COUNT(*) AS cnt FROM lesson_progress WHERE user_id = ?1')
      .bind(authUser.id)
      .first<{ cnt: number }>(),
    c.env.DB.prepare('SELECT COUNT(*) AS cnt FROM hifz_progress WHERE user_id = ?1')
      .bind(authUser.id)
      .first<{ cnt: number }>(),
    c.env.DB.prepare(
      `SELECT journey_id, MAX(cnt) AS best FROM (
         SELECT journey_id, hijri_year, COUNT(*) AS cnt FROM journey_days
         WHERE user_id = ?1 GROUP BY journey_id, hijri_year
       ) GROUP BY journey_id`,
    )
      .bind(authUser.id)
      .all<{ journey_id: string; best: number }>(),
  ])

  const logByDate = new Map<string, { xp: number; status: DayStatus }>()
  for (const r of logsRes.results) {
    logByDate.set(r.local_date, { xp: r.xp, status: r.status })
  }

  const startParsed = parseLocalDate(startDate)
  const days: HeatmapDayItem[] = []
  for (let i = 0; i < totalDays; i++) {
    const d = formatLocalDate(addDaysToGregorian(startParsed, i))
    const hit = logByDate.get(d)
    days.push({
      localDate: d,
      xp: hit?.xp ?? 0,
      status: hit?.status ?? 'open',
    })
  }

  const badges = evaluateUserBadges({
    lessonsCompleted: lessonCountRow?.cnt ?? 0,
    streakBest: bundle.stats.streak_best,
    xpTotal: bundle.stats.xp_total,
    hifzCount: hifzCountRow?.cnt ?? 0,
    journeyBestDays: Object.fromEntries(journeyRows.results.map((r) => [r.journey_id, r.best])),
  })

  const earnedBadges = badges.filter((b) => b.earned)
  if (earnedBadges.length > 0) {
    const nowIso = new Date().toISOString()
    await c.env.DB.batch(
      earnedBadges.map((b) =>
        c.env.DB.prepare(
          `INSERT OR IGNORE INTO badges (user_id, badge_id, season_id, earned_at)
           VALUES (?1, ?2, '', ?3)`,
        ).bind(authUser.id, b.id, nowIso),
      ),
    )
  }

  const response: StatsHeatmapResponse = {
    startDate,
    endDate,
    days,
    badges,
  }
  return c.json(response)
})
