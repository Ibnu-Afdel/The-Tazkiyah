import { Hono } from 'hono'
import type { WorkerEnv } from '../env'
import { registerErrorHandlers } from '../lib/errors'
import { securityHeadersMiddleware } from '../lib/security'
import { authRoutes } from './auth'
import { circleRoutes } from './circles'
import { dailyRoutes } from './daily'
import { healthRoutes } from './health'
import { hifzRoutes } from './hifz'
import { iftarRoutes } from './iftars'
import { journeyRoutes } from './journeys'
import { leagueRoutes } from './leagues'
import { learnRoutes } from './learn'
import { meRoutes } from './me'
import { placesRoutes } from './places'
import { pushRoutes } from './push'
import { quranRoutes } from './quran'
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
  app.route('/', hifzRoutes)
  app.route('/', leagueRoutes)
  app.route('/', circleRoutes)
  app.route('/', placesRoutes)
  app.route('/', pushRoutes)
  app.route('/', quranRoutes)
  app.route('/', journeyRoutes)

  return app
}
