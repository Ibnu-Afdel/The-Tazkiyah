import { Hono } from 'hono'
import type { WorkerEnv } from '../env'
import { registerErrorHandlers } from '../lib/errors'
import { securityHeadersMiddleware } from '../lib/security'
import { authRoutes } from './auth'
import { dailyRoutes } from './daily'
import { healthRoutes } from './health'
import { iftarRoutes } from './iftars'
import { learnRoutes } from './learn'
import { meRoutes } from './me'
import { ramadanRoutes } from './ramadan'

export function createApiApp(): Hono<WorkerEnv> {
  const app = new Hono<WorkerEnv>().basePath('/api/v1')

  registerErrorHandlers(app)
  app.use('*', securityHeadersMiddleware())

  app.route('/', healthRoutes)
  app.route('/', authRoutes)
  app.route('/', meRoutes)
  app.route('/', dailyRoutes)
  app.route('/', learnRoutes)
  app.route('/', ramadanRoutes)
  app.route('/', iftarRoutes)

  return app
}
