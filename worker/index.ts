import { createApiApp } from './api/index'
import type { WorkerBindings } from './env'

const apiApp = createApiApp()

export default {
  async fetch(request: Request, env: WorkerBindings, ctx: ExecutionContext): Promise<Response> {
    const url = new URL(request.url)

    if (url.pathname.startsWith('/api/')) {
      return apiApp.fetch(request, env, ctx)
    }

    if (env.ASSETS) {
      return env.ASSETS.fetch(request)
    }

    return new Response(null, { status: 404 })
  },

  async scheduled(_controller: ScheduledController, _env: WorkerBindings, _ctx: ExecutionContext) {
    // Scheduled jobs (season rollover, leaderboard snapshot, reminders) are added in later phases.
  },
} satisfies ExportedHandler<WorkerBindings>
