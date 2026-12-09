import { applyD1Migrations, type D1Migration } from 'cloudflare:test'
import { env } from 'cloudflare:workers'

interface TestEnv {
  DB: D1Database
  TEST_MIGRATIONS: D1Migration[]
}

export async function setupTestDb(): Promise<D1Database> {
  const testEnv = env as unknown as TestEnv
  await applyD1Migrations(testEnv.DB, testEnv.TEST_MIGRATIONS)
  return testEnv.DB
}
