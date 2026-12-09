import { Hono } from 'hono'
import type { WorkerEnv } from '../env'
import { registerErrorHandlers } from '../lib/errors'
import { securityHeadersMiddleware } from '../lib/security'
import { healthRoutes } from './health'

export function createApiApp(): Hono<WorkerEnv> {
  const app = new Hono<WorkerEnv>().basePath('/api/v1')

  registerErrorHandlers(app)
  app.use('*', securityHeadersMiddleware())

  app.route('/', healthRoutes)

  return app
}
