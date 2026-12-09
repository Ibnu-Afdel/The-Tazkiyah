import { Hono } from 'hono'
import * as v from 'valibot'
import { generateAlias } from '@shared/alias'
import type { GuestAuthResponse } from '@shared/types'
import { requireAuth } from '../auth/middleware'
import { generateSessionToken, sessionExpiryIso, sha256Hex } from '../auth/token'
import { mapUserRow, normalizeTimeZone, type UserRow } from '../db/users'
import type { WorkerEnv } from '../env'
import { rateLimitMiddleware } from '../lib/rateLimit'
import { parseJsonBody } from '../lib/validate'

const GuestAuthSchema = v.object({
  lang: v.optional(v.picklist(['en', 'am', 'ar']), 'en'),
  tz: v.optional(v.string(), 'UTC'),
})

export const authRoutes = new Hono<WorkerEnv>()

authRoutes.post(
  '/auth/guest',
  rateLimitMiddleware({ bucket: 'auth_guest', limit: 20, windowSeconds: 60 }),
  async (c) => {
    const body = await parseJsonBody(c, GuestAuthSchema)
    const lang = body.lang
    const tz = normalizeTimeZone(body.tz)
    const nowIso = new Date().toISOString()

    const inserted = await c.env.DB.prepare(
      `INSERT INTO users (created_at, lang, tz, name_mode, alias, onboarded, last_seen_at)
       VALUES (?1, ?2, ?3, 'alias', '', 0, ?1)
       RETURNING id, created_at, lang, tz, name_mode, nickname, alias, seeker_kind, onboarded, last_seen_at`,
    )
      .bind(nowIso, lang, tz)
      .first<UserRow>()

    if (!inserted) {
      throw new Error('Failed to create guest user')
    }

    const alias = generateAlias(inserted.id, lang)
    const token = generateSessionToken()
    const tokenHash = await sha256Hex(token)
    const expiresAt = sessionExpiryIso()
    const guestUid = crypto.randomUUID()

    await c.env.DB.batch([
      c.env.DB.prepare('UPDATE users SET alias = ?1 WHERE id = ?2').bind(alias, inserted.id),
      c.env.DB.prepare(
        `INSERT INTO identities (provider, provider_uid, user_id, display_name, created_at)
         VALUES ('guest', ?1, ?2, ?3, ?4)`,
      ).bind(guestUid, inserted.id, alias, nowIso),
      c.env.DB.prepare(
        `INSERT INTO settings (user_id, show_ethiopian)
         VALUES (?1, ?2)`,
      ).bind(inserted.id, lang === 'am' ? 1 : 0),
      c.env.DB.prepare(
        `INSERT INTO user_stats (user_id, freezes)
         VALUES (?1, 1)`,
      ).bind(inserted.id),
      c.env.DB.prepare(
        `INSERT INTO sessions (token_hash, user_id, created_at, expires_at)
         VALUES (?1, ?2, ?3, ?4)`,
      ).bind(tokenHash, inserted.id, nowIso, expiresAt),
    ])

    const response: GuestAuthResponse = {
      token,
      user: mapUserRow({ ...inserted, alias }),
    }
    return c.json(response, 201)
  },
)

authRoutes.post(
  '/auth/logout',
  requireAuth(),
  rateLimitMiddleware({ bucket: 'api_default', limit: 60, windowSeconds: 60 }),
  async (c) => {
    const user = c.get('user')!
    await c.env.DB.prepare('DELETE FROM sessions WHERE token_hash = ?1').bind(user.tokenHash).run()
    return c.json({ ok: true })
  },
)
