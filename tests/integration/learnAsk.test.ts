import { env, exports } from 'cloudflare:workers'
import { describe, expect, it } from 'vitest'
import type { GuestAuthResponse, LearnAskResponse } from '@shared/types'
import { createApiApp } from '../../worker/api/index'
import { setupTestDb } from './setup'

const dummyCtx = {
  waitUntil() {},
  passThroughOnException() {},
} as unknown as ExecutionContext

async function createHeaders(): Promise<Record<string, string>> {
  const res = await exports.default.fetch('http://localhost/api/v1/auth/guest', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ lang: 'en', tz: 'UTC' }),
  })
  const guest = (await res.json()) as GuestAuthResponse
  return { Authorization: `Bearer ${guest.token}`, 'Content-Type': 'application/json' }
}

describe('Learn ask API', () => {
  it('declines personal rulings without a search and limits questions per day', async () => {
    await setupTestDb()
    const headers = await createHeaders()
    const app = createApiApp()
    const fakeAi = {
      run: async () => ({ choices: [{ message: { content: '{"kind": "personal"}' } }] }),
    }
    const testEnv = { ...env, QAF_API_KEY: 'qaf_test_key', AI: fakeAi }
    const ask = () =>
      app.fetch(
        new Request('http://localhost/api/v1/learn/ask', {
          method: 'POST',
          headers,
          body: JSON.stringify({
            questionId: 'q_f00_moons',
            question: 'Can I do this in my case?',
          }),
        }),
        testEnv,
        dummyCtx,
      )

    const first = await ask()
    expect(first.status).toBe(200)
    const body = (await first.json()) as LearnAskResponse
    expect(body).toMatchObject({ kind: 'personal', passages: [], left: 2 })
    expect((await ask()).status).toBe(200)
    expect((await ask()).status).toBe(200)
    const blocked = await ask()
    expect(blocked.status).toBe(429)
    expect(((await blocked.json()) as { error: { code: string } }).error.code).toBe('ask_limit')
  })

  it('is off without the library key', async () => {
    await setupTestDb()
    const headers = await createHeaders()
    const res = await exports.default.fetch('http://localhost/api/v1/learn/ask', {
      method: 'POST',
      headers,
      body: JSON.stringify({ questionId: 'q_f00_moons', question: 'Why the moon?' }),
    })
    expect(res.status).toBe(503)
  })
})
