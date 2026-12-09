import type { MiddlewareHandler } from 'hono'
import type { Lang, NameMode, SeekerKind } from '@shared/types'
import type { WorkerEnv } from '../env'
import { AppError } from '../lib/errors'
import { sessionExpiryIso, sha256Hex, shouldRenewSession } from './token'

interface SessionUserRow {
  user_id: number
  lang: Lang
  tz: string
  name_mode: NameMode
  nickname: string | null
  alias: string
  seeker_kind: SeekerKind | null
  onboarded: number
  expires_at: string
}

export function requireAuth(): MiddlewareHandler<WorkerEnv> {
  return async (c, next) => {
    const authHeader = c.req.header('Authorization')
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      throw new AppError(401, 'unauthorized', 'Missing or invalid authorization header')
    }
    const token = authHeader.slice(7).trim()
    if (token.length < 16 || token.length > 256) {
      throw new AppError(401, 'unauthorized', 'Invalid session token')
    }

    const tokenHash = await sha256Hex(token)
    const nowIso = new Date().toISOString()

    const row = await c.env.DB.prepare(
      `SELECT u.id AS user_id, u.lang, u.tz, u.name_mode, u.nickname, u.alias,
              u.seeker_kind, u.onboarded, s.expires_at
       FROM sessions s
       JOIN users u ON u.id = s.user_id
       WHERE s.token_hash = ?1 AND s.expires_at > ?2`,
    )
      .bind(tokenHash, nowIso)
      .first<SessionUserRow>()

    if (!row) {
      throw new AppError(401, 'unauthorized', 'Session expired or invalid')
    }

    if (shouldRenewSession(row.expires_at)) {
      const nextExpiry = sessionExpiryIso()
      c.executionCtx.waitUntil(
        c.env.DB.prepare('UPDATE sessions SET expires_at = ?1 WHERE token_hash = ?2')
          .bind(nextExpiry, tokenHash)
          .run(),
      )
    }

    c.set('user', {
      id: row.user_id,
      lang: row.lang,
      tz: row.tz,
      nameMode: row.name_mode,
      nickname: row.nickname,
      alias: row.alias,
      seekerKind: row.seeker_kind,
      onboarded: row.onboarded === 1,
      tokenHash,
    })

    await next()
  }
}
