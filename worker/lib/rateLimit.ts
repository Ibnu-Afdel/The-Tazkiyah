import type { MiddlewareHandler } from 'hono'
import type { WorkerEnv } from '../env'
import { AppError } from './errors'

export interface RateLimitOptions {
  bucket: string
  limit: number
  windowSeconds: number
}

function getWindowStart(nowMs: number, windowSeconds: number): string {
  const windowMs = windowSeconds * 1000
  const floored = Math.floor(nowMs / windowMs) * windowMs
  return new Date(floored).toISOString()
}

export async function enforceRateLimit(
  db: D1Database,
  key: string,
  limit: number,
  windowSeconds: number,
  nowMs = Date.now(),
): Promise<void> {
  const windowStart = getWindowStart(nowMs, windowSeconds)
  const row = await db
    .prepare(
      `INSERT INTO rate_limits (key, count, window_start)
       VALUES (?1, 1, ?2)
       ON CONFLICT(key) DO UPDATE SET
         count = CASE WHEN rate_limits.window_start = excluded.window_start THEN rate_limits.count + 1 ELSE 1 END,
         window_start = excluded.window_start
       RETURNING count`,
    )
    .bind(key, windowStart)
    .first<{ count: number }>()

  if (row && row.count > limit) {
    throw new AppError(429, 'rate_limited', 'Too many requests, please wait a moment')
  }
}

export function rateLimitMiddleware(options: RateLimitOptions): MiddlewareHandler<WorkerEnv> {
  return async (c, next) => {
    const user = c.get('user')
    const clientIp = c.req.header('CF-Connecting-IP') ?? 'local'
    const subject = user ? `u:${user.id}` : `ip:${clientIp}`
    const key = `${options.bucket}:${subject}`
    await enforceRateLimit(c.env.DB, key, options.limit, options.windowSeconds)
    await next()
  }
}
