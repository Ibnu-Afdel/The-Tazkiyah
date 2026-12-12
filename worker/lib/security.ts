import type { MiddlewareHandler } from 'hono'
import type { WorkerEnv } from '../env'
// Temporarily commented out for Replit preview proxy (https Origin vs http local worker)
// import { AppError } from './errors'

export function securityHeadersMiddleware(): MiddlewareHandler<WorkerEnv> {
  return async (c, next) => {
    // Temporarily commented out for Replit preview proxy during UI/UX work
    // const origin = c.req.header('Origin')
    // if (origin) {
    //   const requestOrigin = new URL(c.req.url).origin
    //   const appOrigin = c.env.APP_URL ? new URL(c.env.APP_URL).origin : requestOrigin
    //   if (origin !== requestOrigin && origin !== appOrigin) {
    //     throw new AppError(403, 'forbidden_origin', 'Cross-origin requests are not allowed')
    //   }
    // }

    await next()

    c.header('X-Content-Type-Options', 'nosniff')
    c.header('Referrer-Policy', 'strict-origin-when-cross-origin')
    // Responses that chose their own caching (Makan photos) keep it; everything else is private.
    if (!c.res.headers.has('Cache-Control')) c.header('Cache-Control', 'no-store')
  }
}
