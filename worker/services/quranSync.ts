// Reading reported to the user's Quran.com account (Quran Foundation User APIs):
// an activity day (counts toward their Quran.com streak and goals) and the reading
// position (resume on Quran.com). Tokens are refreshed when they are about to expire.
import { ayahRange, type QuranActivity } from '@shared/quranActivity'
import type { WorkerBindings } from '../env'
import { getQuranOAuthEndpoints, openToken, sealToken } from './quranAuth'

interface LinkRow {
  user_id: number
  access_token: string
  refresh_token: string | null
  expires_at: string
  last_sync_at: string | null
}

/** Uthmani Hafs: the script Tazkiyah shows. */
const MUSHAF_UTHMANI_HAFS = 4
const REFRESH_MARGIN_MS = 60_000

export function loadQuranLink(db: D1Database, userId: number): Promise<LinkRow | null> {
  return db
    .prepare(
      'SELECT user_id, access_token, refresh_token, expires_at, last_sync_at FROM quran_links WHERE user_id = ?1',
    )
    .bind(userId)
    .first<LinkRow>()
}

async function openOrNull(secret: string, sealed: string): Promise<string | null> {
  try {
    return await openToken(secret, sealed)
  } catch {
    return null
  }
}

/** A usable access token; null when the link is gone or Quran ID refuses the refresh (the link is then removed). */
async function accessTokenFor(env: WorkerBindings, link: LinkRow): Promise<string | null> {
  const secret = env.QF_CLIENT_SECRET
  if (!secret || !env.QF_CLIENT_ID) return null
  if (Date.parse(link.expires_at) - Date.now() > REFRESH_MARGIN_MS) {
    const token = await openOrNull(secret, link.access_token)
    if (token) return token
  }
  const refresh = link.refresh_token ? await openOrNull(secret, link.refresh_token) : null
  const drop = () =>
    env.DB.prepare('DELETE FROM quran_links WHERE user_id = ?1').bind(link.user_id).run()
  if (!refresh) {
    await drop()
    return null
  }
  const res = await fetch(getQuranOAuthEndpoints(env.QF_ENV).token, {
    method: 'POST',
    headers: {
      Authorization: `Basic ${btoa(`${env.QF_CLIENT_ID}:${secret}`)}`,
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: new URLSearchParams({ grant_type: 'refresh_token', refresh_token: refresh }).toString(),
  })
  if (res.status === 400 || res.status === 401) {
    await drop()
    return null
  }
  if (!res.ok) return null
  const tokens = (await res.json()) as {
    access_token?: string
    refresh_token?: string
    expires_in?: number
  }
  if (!tokens.access_token) return null
  const expiresAt = new Date(Date.now() + Math.max(60, tokens.expires_in ?? 3600) * 1000)
  await env.DB.prepare(
    'UPDATE quran_links SET access_token = ?1, refresh_token = ?2, expires_at = ?3 WHERE user_id = ?4',
  )
    .bind(
      await sealToken(secret, tokens.access_token),
      await sealToken(secret, tokens.refresh_token ?? refresh),
      expiresAt.toISOString(),
      link.user_id,
    )
    .run()
  return tokens.access_token
}

function userApi(
  env: WorkerBindings,
  token: string,
  path: string,
  init: { method?: string; body?: unknown; tz?: string } = {},
): Promise<Response> {
  const headers: Record<string, string> = {
    'x-auth-token': token,
    'x-client-id': env.QF_CLIENT_ID ?? '',
  }
  if (init.tz) headers['x-timezone'] = init.tz
  if (init.body !== undefined) headers['Content-Type'] = 'application/json'
  return fetch(getQuranOAuthEndpoints(env.QF_ENV).userApiBase + path, {
    method: init.method ?? 'GET',
    headers,
    body: init.body === undefined ? undefined : JSON.stringify(init.body),
  })
}

/** Reports ayahs read; false when the user has no link or Quran.com refused. */
export async function reportQuranActivity(
  env: WorkerBindings,
  user: { id: number; tz: string },
  activity: QuranActivity,
): Promise<boolean> {
  const link = await loadQuranLink(env.DB, user.id)
  if (!link) return false
  const token = await accessTokenFor(env, link)
  if (!token) {
    console.error(JSON.stringify({ event: 'quran_sync_no_token' }))
    return false
  }
  const [day, session] = await Promise.all([
    userApi(env, token, '/v1/activity-days', {
      method: 'POST',
      tz: user.tz,
      body: {
        type: 'QURAN',
        seconds: activity.seconds,
        ranges: [ayahRange(activity)],
        mushafId: MUSHAF_UTHMANI_HAFS,
      },
    }),
    userApi(env, token, '/v1/reading-sessions', {
      method: 'POST',
      body: { chapterNumber: activity.surah, verseNumber: activity.to },
    }),
  ])
  if (!day.ok || !session.ok) {
    // Quran.com's error bodies say which field or scope it refused; they hold no token.
    const reason = async (res: Response) => (res.ok ? '' : (await res.text()).slice(0, 300))
    console.error(
      JSON.stringify({
        event: 'quran_sync_failed',
        activityStatus: day.status,
        activityError: await reason(day),
        sessionStatus: session.status,
        sessionError: await reason(session),
      }),
    )
    return false
  }
  await env.DB.prepare('UPDATE quran_links SET last_sync_at = ?1 WHERE user_id = ?2')
    .bind(new Date().toISOString(), user.id)
    .run()
  return true
}

/** The user's current Quran streak on Quran.com, in days; null when it cannot be read. */
export async function quranStreakDays(
  env: WorkerBindings,
  link: LinkRow,
  tz: string,
): Promise<number | null> {
  try {
    const token = await accessTokenFor(env, link)
    if (!token) return null
    const res = await userApi(env, token, '/v1/streaks/current-streak-days?type=QURAN', { tz })
    if (!res.ok) return null
    const data = (await res.json()) as { data?: { days?: unknown } }
    return typeof data.data?.days === 'number' ? data.data.days : null
  } catch {
    return null
  }
}
