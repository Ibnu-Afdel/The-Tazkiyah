import { createApiApp } from './api/index'
import { cleanupExpiredIftars } from './db/iftars'
import { parseServerHijriOffset } from './db/xp'
import type { WorkerBindings } from './env'
import {
  computeCurrentSeasonSpec,
  ensureActiveSeason,
  refreshAllTimeLeaderboard,
  rolloverClosingSeasons,
} from './jobs/leagues'
import { runScheduledPushReminders } from './jobs/push'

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

  async scheduled(_controller: ScheduledController, env: WorkerBindings, _ctx: ExecutionContext) {
    const spec = computeCurrentSeasonSpec(new Date(), parseServerHijriOffset(env.HIJRI_OFFSET_DAYS))
    await ensureActiveSeason(env.DB, spec)
    await Promise.all([
      cleanupExpiredIftars(env.DB),
      rolloverClosingSeasons(env.DB),
      refreshAllTimeLeaderboard(env.DB, env.KV),
      runScheduledPushReminders(env),
    ])
  },
} satisfies ExportedHandler<WorkerBindings>
