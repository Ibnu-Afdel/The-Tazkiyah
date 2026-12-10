import { Hono } from 'hono'
import * as v from 'valibot'
import { requireAuth } from '../auth/middleware'
import { sha256Hex } from '../auth/token'
import { getUserBundle } from '../db/users'
import type { WorkerEnv } from '../env'
import { computeUtcMinuteForLocalHour, pushLatestKvKey } from '../jobs/push'
import { AppError } from '../lib/errors'
import { rateLimitMiddleware } from '../lib/rateLimit'
import { parseJsonBody } from '../lib/validate'

const SubscribeSchema = v.object({
  endpoint: v.pipe(v.string(), v.url(), v.maxLength(1024)),
  keys: v.object({
    p256dh: v.pipe(v.string(), v.minLength(16), v.maxLength(512)),
    auth: v.pipe(v.string(), v.minLength(8), v.maxLength(256)),
  }),
})

const UnsubscribeSchema = v.optional(
  v.object({
    endpoint: v.optional(v.pipe(v.string(), v.url(), v.maxLength(1024))),
  }),
)

export const pushRoutes = new Hono<WorkerEnv>()

const authGuard = requireAuth()
const defaultRateLimit = rateLimitMiddleware({
  bucket: 'api_default',
  limit: 60,
  windowSeconds: 60,
})

pushRoutes.post('/push/subscribe', defaultRateLimit, authGuard, async (c) => {
  if (!c.env.VAPID_PUBLIC_KEY || !c.env.VAPID_PRIVATE_KEY) {
    throw new AppError(503, 'push_off', 'Push reminders are not configured.')
  }

  const authUser = c.get('user')!
  const body = await parseJsonBody(c, SubscribeSchema)

  if (!body.endpoint.startsWith('https://')) {
    throw new AppError(400, 'validation_error', 'Push endpoint must use HTTPS.')
  }

  const bundle = await getUserBundle(c.env.DB, authUser.id)
  if (!bundle) {
    throw new AppError(404, 'user_not_found', 'Account not found.')
  }

  const notifyMinuteUtc = computeUtcMinuteForLocalHour(
    bundle.user.tz,
    bundle.settings.reminder_hour,
  )

  await c.env.DB.prepare(
    `INSERT INTO push_subscriptions (endpoint, user_id, p256dh, auth, notify_minute_utc, created_at)
     VALUES (?1, ?2, ?3, ?4, ?5, ?6)
     ON CONFLICT(endpoint) DO UPDATE SET
       user_id = excluded.user_id,
       p256dh = excluded.p256dh,
       auth = excluded.auth,
       notify_minute_utc = excluded.notify_minute_utc`,
  )
    .bind(
      body.endpoint,
      authUser.id,
      body.keys.p256dh,
      body.keys.auth,
      notifyMinuteUtc,
      new Date().toISOString(),
    )
    .run()

  return c.json({ ok: true })
})

pushRoutes.delete('/push/subscribe', defaultRateLimit, authGuard, async (c) => {
  const authUser = c.get('user')!
  let endpoint: string | undefined
  try {
    const raw = await c.req.text()
    if (raw.trim()) {
      const parsed = v.parse(UnsubscribeSchema, JSON.parse(raw))
      endpoint = parsed?.endpoint
    }
  } catch {
    throw new AppError(400, 'validation_error', 'Invalid request body')
  }

  if (endpoint) {
    await c.env.DB.prepare('DELETE FROM push_subscriptions WHERE endpoint = ?1 AND user_id = ?2')
      .bind(endpoint, authUser.id)
      .run()
  } else {
    await c.env.DB.prepare('DELETE FROM push_subscriptions WHERE user_id = ?1')
      .bind(authUser.id)
      .run()
  }
  return c.body(null, 204)
})

pushRoutes.get('/push/latest', defaultRateLimit, async (c) => {
  let targetUserId: number | null = null

  const endpoint = c.req.query('endpoint')
  if (endpoint) {
    const sub = await c.env.DB.prepare('SELECT user_id FROM push_subscriptions WHERE endpoint = ?1')
      .bind(endpoint)
      .first<{ user_id: number }>()
    targetUserId = sub?.user_id ?? null
  }

  if (targetUserId === null) {
    const authHeader = c.req.header('Authorization')
    if (authHeader?.startsWith('Bearer ')) {
      const token = authHeader.slice(7).trim()
      if (token.length >= 16 && token.length <= 256) {
        const tokenHash = await sha256Hex(token)
        const sess = await c.env.DB.prepare(
          'SELECT user_id FROM sessions WHERE token_hash = ?1 AND expires_at > ?2',
        )
          .bind(tokenHash, new Date().toISOString())
          .first<{ user_id: number }>()
        targetUserId = sess?.user_id ?? null
      }
    }
  }

  if (targetUserId === null) {
    throw new AppError(401, 'unauthorized', 'Missing subscription or authorization')
  }

  const latest = await c.env.KV.get<{ title: string; body: string; url: string }>(
    pushLatestKvKey(targetUserId),
    'json',
  )
  return c.json(
    latest ?? {
      title: 'Tazkiyah',
      body: 'Open Tazkiyah to continue today.',
      url: '/',
    },
  )
})
