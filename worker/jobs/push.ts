import type { WorkerBindings } from '../env'
import { sendPayloadlessPush } from '../services/webpush'

export const PUSH_MAX_PER_DAY = 2

export function getLocalHourMinute(
  tz: string,
  now: Date = new Date(),
): { hour: number; minute: number; localDate: string } {
  try {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: tz,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).formatToParts(now)
    const get = (type: string) => parts.find((p) => p.type === type)?.value ?? '00'
    const hourRaw = Number(get('hour'))
    return {
      localDate: `${get('year')}-${get('month')}-${get('day')}`,
      hour: hourRaw === 24 ? 0 : hourRaw,
      minute: Number(get('minute')),
    }
  } catch {
    const iso = now.toISOString()
    return {
      localDate: iso.slice(0, 10),
      hour: now.getUTCHours(),
      minute: now.getUTCMinutes(),
    }
  }
}

/**
 * Computes UTC minute-of-day (0..1439) matching a desired local hour (at minute 0).
 */
export function computeUtcMinuteForLocalHour(
  tz: string,
  localHour: number | null,
  now: Date = new Date(),
): number | null {
  if (localHour === null || !Number.isInteger(localHour) || localHour < 6 || localHour > 21) {
    return null
  }
  const { hour, minute } = getLocalHourMinute(tz, now)
  const currentLocalMin = hour * 60 + minute
  const currentUtcMin = now.getUTCHours() * 60 + now.getUTCMinutes()
  const offsetMin = (currentLocalMin - currentUtcMin + 1440) % 1440
  return (localHour * 60 - offsetMin + 1440) % 1440
}

export function isQuietHourLocal(hour: number): boolean {
  return hour >= 22 || hour < 6
}

export function pushLatestKvKey(userId: number): string {
  return `push:latest:${userId}`
}

export async function dispatchPushNotification(
  env: WorkerBindings,
  params: {
    userId: number
    messageKey: string
    localDate: string
    title: string
    body: string
    url: string
  },
): Promise<boolean> {
  if (!env.VAPID_PUBLIC_KEY || !env.VAPID_PRIVATE_KEY) {
    return false
  }

  const [subsRes, logCountRow] = await Promise.all([
    env.DB.prepare('SELECT endpoint FROM push_subscriptions WHERE user_id = ?1')
      .bind(params.userId)
      .all<{ endpoint: string }>(),
    env.DB.prepare(
      `SELECT COUNT(*) AS cnt,
              MAX(CASE WHEN message_key = ?2 THEN 1 ELSE 0 END) AS already_sent
       FROM send_log
       WHERE user_id = ?1 AND local_date = ?3`,
    )
      .bind(params.userId, params.messageKey, params.localDate)
      .first<{ cnt: number; already_sent: number }>(),
  ])

  if (subsRes.results.length === 0) return false
  if ((logCountRow?.cnt ?? 0) >= PUSH_MAX_PER_DAY) return false
  if (logCountRow?.already_sent === 1) return false

  await env.KV.put(
    pushLatestKvKey(params.userId),
    JSON.stringify({ title: params.title, body: params.body, url: params.url }),
    { expirationTtl: 86_400 },
  )

  let sentAny = false
  for (const sub of subsRes.results) {
    try {
      const res = await sendPayloadlessPush(
        sub.endpoint,
        env.VAPID_PUBLIC_KEY,
        env.VAPID_PRIVATE_KEY,
      )
      if (res.gone) {
        await env.DB.prepare('DELETE FROM push_subscriptions WHERE endpoint = ?1')
          .bind(sub.endpoint)
          .run()
      } else if (res.ok) {
        sentAny = true
      }
    } catch {
      // Network hiccup; keep subscription
    }
  }

  if (sentAny) {
    await env.DB.prepare(
      'INSERT OR IGNORE INTO send_log (user_id, message_key, local_date) VALUES (?1, ?2, ?3)',
    )
      .bind(params.userId, params.messageKey, params.localDate)
      .run()
  }

  return sentAny
}

export async function runScheduledPushReminders(
  env: WorkerBindings,
  now: Date = new Date(),
): Promise<number> {
  if (!env.VAPID_PUBLIC_KEY || !env.VAPID_PRIVATE_KEY) {
    return 0
  }

  const rows = await env.DB.prepare(
    `SELECT DISTINCT u.id AS user_id, u.tz, st.reminder_hour, st.streak_nudge,
            us.streak_current
     FROM push_subscriptions p
     JOIN users u ON u.id = p.user_id
     JOIN settings st ON st.user_id = u.id
     JOIN user_stats us ON us.user_id = u.id
     LIMIT 200`,
  ).all<{
    user_id: number
    tz: string
    reminder_hour: number | null
    streak_nudge: number
    streak_current: number
  }>()

  let sentCount = 0
  for (const row of rows.results) {
    const local = getLocalHourMinute(row.tz, now)
    if (isQuietHourLocal(local.hour)) {
      continue
    }

    // 1. Daily lesson reminder in the user's chosen hour (first 10-min slot: minute < 10)
    if (row.reminder_hour !== null && local.hour === row.reminder_hour && local.minute < 10) {
      const sent = await dispatchPushNotification(env, {
        userId: row.user_id,
        messageKey: 'daily_lesson',
        localDate: local.localDate,
        title: 'Tazkiyah',
        body: 'A short daily lesson is ready for you.',
        url: '/learn',
      })
      if (sent) sentCount++
    }

    // 2. Streak save-nudge at 20:30 local (20:25..20:39) if streak >= 3 and today not met
    if (
      row.streak_nudge === 1 &&
      row.streak_current >= 3 &&
      local.hour === 20 &&
      local.minute >= 25 &&
      local.minute < 40
    ) {
      const dayLog = await env.DB.prepare(
        'SELECT status FROM day_log WHERE user_id = ?1 AND local_date = ?2',
      )
        .bind(row.user_id, local.localDate)
        .first<{ status: string }>()

      if (dayLog?.status !== 'met') {
        const sent = await dispatchPushNotification(env, {
          userId: row.user_id,
          messageKey: 'streak_nudge',
          localDate: local.localDate,
          title: 'Tazkiyah',
          body: 'Keep your streak going today.',
          url: '/',
        })
        if (sent) sentCount++
      }
    }
  }

  return sentCount
}
