import { Hono } from 'hono'
import type { HealthResponse } from '@shared/types'
import versionJson from '../../content/version.json'
import type { WorkerEnv } from '../env'

export const healthRoutes = new Hono<WorkerEnv>()

healthRoutes.get('/health', (c) => {
  const body: HealthResponse = {
    ok: true,
    version: versionJson.version,
    time: new Date().toISOString(),
  }
  return c.json(body)
})
