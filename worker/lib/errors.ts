import type { Hono } from 'hono'
import type { ContentfulStatusCode } from 'hono/utils/http-status'
import type { ApiErrorBody } from '@shared/types'
import type { AppContext, WorkerEnv } from '../env'

export class AppError extends Error {
  readonly status: ContentfulStatusCode
  readonly code: string

  constructor(status: ContentfulStatusCode, code: string, message: string) {
    super(message)
    this.name = 'AppError'
    this.status = status
    this.code = code
  }
}

export function errorJson(
  c: AppContext,
  status: ContentfulStatusCode,
  code: string,
  message: string,
) {
  const body: ApiErrorBody = { error: { code, message } }
  return c.json(body, status)
}

export function registerErrorHandlers(app: Hono<WorkerEnv>): void {
  app.onError((err, c) => {
    if (err instanceof AppError) {
      return errorJson(c, err.status, err.code, err.message)
    }
    console.error('Unhandled API error:', err instanceof Error ? err.message : 'unknown error')
    return errorJson(c, 500, 'internal_error', 'Internal server error')
  })

  app.notFound((c) => {
    return errorJson(c, 404, 'not_found', 'Endpoint not found')
  })
}
