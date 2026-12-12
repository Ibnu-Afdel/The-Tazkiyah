import { Hono } from 'hono'
import * as v from 'valibot'
import { generateAlias } from '@shared/alias'
import type { GuestAuthResponse } from '@shared/types'
import { requireAuth } from '../auth/middleware'
import { generateSessionToken, sessionExpiryIso, sha256Hex } from '../auth/token'
import { getUserBundle, mapUserRow, normalizeTimeZone, type UserRow } from '../db/users'
import type { WorkerEnv } from '../env'
import { AppError } from '../lib/errors'
import { rateLimitMiddleware } from '../lib/rateLimit'
import { parseJsonBody } from '../lib/validate'
import {
  decodeJwtPayload,
  getQuranOAuthEndpoints,
  openToken,
  pkceChallengeS256,
  randomTokenUrlSafe,
  sealToken,
} from '../services/quranAuth'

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

const FinishQuranAuthSchema = v.object({
  code: v.pipe(v.string(), v.minLength(12), v.maxLength(128)),
})

const OAUTH_STATE_MAX_AGE_MS = 600_000 // 10 minutes
/** Sign-in, a refresh token, the profile name, and the User APIs Tazkiyah writes to (activity days, reading sessions, streak). */
const QURAN_ID_SCOPES = 'openid offline_access user activity_day reading_session streak'
const QAUTH_FINISH_KV_PREFIX = 'qauth:'
/** Where a sign-in started (the site the user is on), by OAuth state. */
const QAUTH_RETURN_KV_PREFIX = 'qreturn:'
const QAUTH_RETURN_TTL_SECONDS = 600

function appBaseUrl(envUrl: string, requestUrl: string): string {
  const trimmed = envUrl?.trim().replace(/\/+$/g, '')
  if (trimmed) return trimmed
  return new URL(requestUrl).origin
}

async function resolveOptionalUserId(c: {
  req: { header: (name: string) => string | undefined }
  env: WorkerEnv['Bindings']
}): Promise<number | null> {
  const authHeader = c.req.header('Authorization')
  if (!authHeader || !authHeader.startsWith('Bearer ')) return null
  const token = authHeader.slice(7).trim()
  if (token.length < 16 || token.length > 256) return null
  const tokenHash = await sha256Hex(token)
  const row = await c.env.DB.prepare(
    'SELECT user_id FROM sessions WHERE token_hash = ?1 AND expires_at > ?2',
  )
    .bind(tokenHash, new Date().toISOString())
    .first<{ user_id: number }>()
  return row?.user_id ?? null
}

authRoutes.get(
  '/auth/quran/start',
  rateLimitMiddleware({ bucket: 'auth_quran', limit: 30, windowSeconds: 60 }),
  async (c) => {
    if (!c.env.QF_CLIENT_ID || !c.env.QF_CLIENT_SECRET) {
      throw new AppError(503, 'quran_id_off', 'Quran ID is not configured.')
    }

    const userId = await resolveOptionalUserId(c)
    const state = randomTokenUrlSafe(24)
    const verifier = randomTokenUrlSafe(32)
    const nonce = randomTokenUrlSafe(24)
    const challenge = await pkceChallengeS256(verifier)
    const nowIso = new Date().toISOString()

    await c.env.DB.prepare(
      `INSERT INTO oauth_states (state, user_id, verifier, nonce, created_at)
       VALUES (?1, ?2, ?3, ?4, ?5)`,
    )
      .bind(state, userId, verifier, nonce, nowIso)
      .run()

    const endpoints = getQuranOAuthEndpoints(c.env.QF_ENV)
    const base = appBaseUrl(c.env.APP_URL, c.req.url)
    // Quran ID only knows one callback (APP_URL). The request reached this Worker, so its
    // origin is one of this app's own hosts: send the user back there, where their session is.
    const startOrigin = new URL(c.req.url).origin
    if (startOrigin !== base) {
      await c.env.KV.put(`${QAUTH_RETURN_KV_PREFIX}${state}`, startOrigin, {
        expirationTtl: QAUTH_RETURN_TTL_SECONDS,
      })
    }
    const params = new URLSearchParams({
      client_id: c.env.QF_CLIENT_ID,
      redirect_uri: `${base}/api/v1/auth/quran/callback`,
      response_type: 'code',
      scope: QURAN_ID_SCOPES,
      state,
      nonce,
      code_challenge: challenge,
      code_challenge_method: 'S256',
    })

    const authorizeUrl = `${endpoints.authorize}?${params.toString()}`
    if (c.req.query('json') === '1') {
      return c.json({ url: authorizeUrl })
    }
    return c.redirect(authorizeUrl, 302)
  },
)

authRoutes.get(
  '/auth/quran/callback',
  rateLimitMiddleware({ bucket: 'auth_quran_cb', limit: 30, windowSeconds: 60 }),
  async (c) => {
    const base = appBaseUrl(c.env.APP_URL, c.req.url)
    if (!c.env.QF_CLIENT_ID || !c.env.QF_CLIENT_SECRET) {
      return c.redirect(`${base}/auth/done?error=quran_id_off`, 302)
    }

    const oauthErr = c.req.query('error')
    const code = c.req.query('code')
    const state = c.req.query('state')
    const returnBase =
      (state ? await c.env.KV.get(`${QAUTH_RETURN_KV_PREFIX}${state}`) : null) ?? base
    if (oauthErr || !code || !state) {
      return c.redirect(`${returnBase}/auth/done?error=cancelled`, 302)
    }

    const saved = await c.env.DB.prepare(
      'DELETE FROM oauth_states WHERE state = ?1 RETURNING state, user_id, verifier, nonce, created_at',
    )
      .bind(state)
      .first<{
        state: string
        user_id: number | null
        verifier: string
        nonce: string
        created_at: string
      }>()

    if (!saved || Date.now() - Date.parse(saved.created_at) > OAUTH_STATE_MAX_AGE_MS) {
      return c.redirect(`${returnBase}/auth/done?error=invalid_state`, 302)
    }

    const endpoints = getQuranOAuthEndpoints(c.env.QF_ENV)
    const basicCreds = btoa(`${c.env.QF_CLIENT_ID}:${c.env.QF_CLIENT_SECRET}`)
    const tokenRes = await fetch(endpoints.token, {
      method: 'POST',
      headers: {
        Authorization: `Basic ${basicCreds}`,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: new URLSearchParams({
        grant_type: 'authorization_code',
        code,
        redirect_uri: `${base}/api/v1/auth/quran/callback`,
        code_verifier: saved.verifier,
        client_id: c.env.QF_CLIENT_ID,
      }).toString(),
    })

    if (!tokenRes.ok) {
      return c.redirect(`${returnBase}/auth/done?error=token_exchange_failed`, 302)
    }

    const tokens = (await tokenRes.json()) as {
      access_token?: string
      refresh_token?: string
      expires_in?: number
      id_token?: string
    }
    if (!tokens.access_token) {
      return c.redirect(`${returnBase}/auth/done?error=token_missing`, 302)
    }

    let sub: string | null = null
    let displayName: string | null = null
    if (tokens.id_token) {
      const claims = decodeJwtPayload(tokens.id_token)
      sub = typeof claims?.sub === 'string' && claims.sub ? claims.sub : null
      displayName =
        typeof claims?.name === 'string' && claims.name.trim()
          ? claims.name.trim().slice(0, 60)
          : null
    }

    if (!sub) {
      const infoRes = await fetch(`${endpoints.userApiBase}/userinfo`, {
        headers: {
          'x-auth-token': tokens.access_token,
          'x-client-id': c.env.QF_CLIENT_ID,
        },
      })
      if (infoRes.ok) {
        const info = (await infoRes.json()) as { sub?: string; name?: string }
        sub = typeof info.sub === 'string' && info.sub ? info.sub : null
        if (!displayName && typeof info.name === 'string' && info.name.trim()) {
          displayName = info.name.trim().slice(0, 60)
        }
      }
    }

    if (!sub) {
      return c.redirect(`${returnBase}/auth/done?error=profile_missing`, 302)
    }

    const nowIso = new Date().toISOString()
    const expiresAt = new Date(
      Date.now() + Math.max(60, tokens.expires_in ?? 3600) * 1000,
    ).toISOString()
    const sealedAccess = await sealToken(c.env.QF_CLIENT_SECRET, tokens.access_token)
    const sealedRefresh = tokens.refresh_token
      ? await sealToken(c.env.QF_CLIENT_SECRET, tokens.refresh_token)
      : null

    const existingIdentity = await c.env.DB.prepare(
      "SELECT user_id FROM identities WHERE provider = 'quran' AND provider_uid = ?1",
    )
      .bind(sub)
      .first<{ user_id: number }>()

    let targetUserId: number
    if (saved.user_id !== null) {
      if (existingIdentity && existingIdentity.user_id !== saved.user_id) {
        return c.redirect(`${returnBase}/auth/done?error=already_linked`, 302)
      }
      targetUserId = saved.user_id
    } else if (existingIdentity) {
      targetUserId = existingIdentity.user_id
    } else {
      const created = await c.env.DB.prepare(
        `INSERT INTO users (created_at, lang, tz, name_mode, alias, onboarded, last_seen_at)
         VALUES (?1, 'en', 'UTC', ?2, '', 0, ?1)
         RETURNING id`,
      )
        .bind(nowIso, displayName ? 'quran' : 'alias')
        .first<{ id: number }>()
      if (!created) {
        return c.redirect(`${returnBase}/auth/done?error=account_create_failed`, 302)
      }
      targetUserId = created.id
      const alias = generateAlias(targetUserId, 'en')
      await c.env.DB.batch([
        c.env.DB.prepare('UPDATE users SET alias = ?1 WHERE id = ?2').bind(alias, targetUserId),
        c.env.DB.prepare('INSERT INTO settings (user_id) VALUES (?1)').bind(targetUserId),
        c.env.DB.prepare('INSERT INTO user_stats (user_id, freezes) VALUES (?1, 1)').bind(
          targetUserId,
        ),
      ])
    }

    await c.env.DB.batch([
      c.env.DB.prepare(
        `INSERT INTO identities (provider, provider_uid, user_id, display_name, created_at)
         VALUES ('quran', ?1, ?2, ?3, ?4)
         ON CONFLICT(provider, provider_uid) DO UPDATE SET
           display_name = excluded.display_name`,
      ).bind(sub, targetUserId, displayName, nowIso),
      c.env.DB.prepare(
        `INSERT INTO quran_links (user_id, sub, name, access_token, refresh_token, expires_at, connected_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)
         ON CONFLICT(user_id) DO UPDATE SET
           sub = excluded.sub,
           name = excluded.name,
           access_token = excluded.access_token,
           refresh_token = COALESCE(excluded.refresh_token, quran_links.refresh_token),
           expires_at = excluded.expires_at,
           connected_at = excluded.connected_at`,
      ).bind(targetUserId, sub, displayName, sealedAccess, sealedRefresh, expiresAt, nowIso),
    ])

    const oneTimeCode = randomTokenUrlSafe(24)
    await c.env.KV.put(
      `${QAUTH_FINISH_KV_PREFIX}${oneTimeCode}`,
      JSON.stringify({ userId: targetUserId }),
      {
        expirationTtl: 60,
      },
    )

    return c.redirect(`${returnBase}/auth/done?code=${encodeURIComponent(oneTimeCode)}`, 302)
  },
)

authRoutes.post(
  '/auth/quran/finish',
  rateLimitMiddleware({ bucket: 'auth_quran_fin', limit: 30, windowSeconds: 60 }),
  async (c) => {
    const body = await parseJsonBody(c, FinishQuranAuthSchema)
    const key = `${QAUTH_FINISH_KV_PREFIX}${body.code}`
    const stored = await c.env.KV.get<{ userId: number }>(key, 'json')
    await c.env.KV.delete(key)

    if (!stored?.userId) {
      throw new AppError(400, 'invalid_code', 'Sign-in code is invalid or expired.')
    }

    const bundle = await getUserBundle(c.env.DB, stored.userId)
    if (!bundle) {
      throw new AppError(404, 'user_not_found', 'Account not found.')
    }

    const token = generateSessionToken()
    const tokenHash = await sha256Hex(token)
    const nowIso = new Date().toISOString()
    const expiresAt = sessionExpiryIso()

    await c.env.DB.prepare(
      `INSERT INTO sessions (token_hash, user_id, created_at, expires_at)
       VALUES (?1, ?2, ?3, ?4)`,
    )
      .bind(tokenHash, bundle.user.id, nowIso, expiresAt)
      .run()

    const response: GuestAuthResponse = {
      token,
      user: mapUserRow(bundle.user, bundle.quranName),
    }
    return c.json(response)
  },
)

authRoutes.delete(
  '/auth/quran',
  requireAuth(),
  rateLimitMiddleware({ bucket: 'api_default', limit: 30, windowSeconds: 60 }),
  async (c) => {
    const authUser = c.get('user')!
    const link = await c.env.DB.prepare('SELECT access_token FROM quran_links WHERE user_id = ?1')
      .bind(authUser.id)
      .first<{ access_token: string }>()

    if (link && c.env.QF_CLIENT_ID && c.env.QF_CLIENT_SECRET) {
      try {
        const plainToken = await openToken(c.env.QF_CLIENT_SECRET, link.access_token)
        const endpoints = getQuranOAuthEndpoints(c.env.QF_ENV)
        const basicCreds = btoa(`${c.env.QF_CLIENT_ID}:${c.env.QF_CLIENT_SECRET}`)
        await fetch(endpoints.revoke, {
          method: 'POST',
          headers: {
            Authorization: `Basic ${basicCreds}`,
            'Content-Type': 'application/x-www-form-urlencoded',
          },
          body: new URLSearchParams({ token: plainToken }).toString(),
        })
      } catch {
        // Best-effort remote revoke
      }
    }

    await c.env.DB.batch([
      c.env.DB.prepare('DELETE FROM quran_links WHERE user_id = ?1').bind(authUser.id),
      c.env.DB.prepare("DELETE FROM identities WHERE user_id = ?1 AND provider = 'quran'").bind(
        authUser.id,
      ),
      c.env.DB.prepare(
        "UPDATE users SET name_mode = 'alias' WHERE id = ?1 AND name_mode = 'quran'",
      ).bind(authUser.id),
    ])

    return c.body(null, 204)
  },
)
