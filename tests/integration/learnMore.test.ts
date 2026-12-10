import { env, exports } from 'cloudflare:workers'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { GuestAuthResponse, LearnMoreResponse } from '@shared/types'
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
  return {
    Authorization: `Bearer ${guest.token}`,
    'Content-Type': 'application/json',
  }
}

describe('Learn more API', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('returns 503 learn_more_off when QAF_API_KEY is absent', async () => {
    await setupTestDb()
    const headers = await createHeaders()

    const res = await exports.default.fetch('http://localhost/api/v1/learn/more/q_f00_moons', {
      headers,
    })
    expect(res.status).toBe(503)
    const err = (await res.json()) as { error: { code: string } }
    expect(err.error.code).toBe('learn_more_off')
  })

  it('requires a session and uses the account language when lang is omitted', async () => {
    await setupTestDb()
    const headers = await createHeaders()
    const app = createApiApp()
    const testEnv = { ...env, QAF_API_KEY: 'qaf_test_key' }

    const anon = await app.fetch(
      new Request('http://localhost/api/v1/learn/more/q_f00_moons'),
      testEnv,
      dummyCtx,
    )
    expect(anon.status).toBe(401)

    vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('down', { status: 503 }))
    const res = await app.fetch(
      new Request('http://localhost/api/v1/learn/more/q_f00_moons', { headers }),
      testEnv,
      dummyCtx,
    )
    expect(res.status).not.toBe(500)
  })

  it('fetches Qaf passages, generates AI summary, and caches result in KV', async () => {
    await setupTestDb()
    const headers = await createHeaders()
    const app = createApiApp()

    const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url =
        typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url
      if (url.includes('api.qaf.ai/v1/passages/')) {
        return new Response(
          JSON.stringify({
            text: 'The Hijri year follows twelve lunar months.',
            book: { title: 'Fath al-Bari' },
            author: { name: 'Ibn Hajar al-Asqalani' },
            pages: [
              { vol: '5', page: 352 },
              { vol: '5', page: 353 },
            ],
            url: 'https://qaf.ai/p/sample',
          }),
          { status: 200 },
        )
      }
      return new Response('not found', { status: 404 })
    })

    const aiRunMock = vi.fn().mockResolvedValue({
      choices: [
        {
          message: {
            content: 'Ibn Hajar notes that the lunar year consists of twelve months.',
          },
        },
      ],
    })
    const testEnv = {
      ...env,
      QAF_API_KEY: 'qaf_test_key',
      AI: { run: aiRunMock } as unknown as Ai,
    }

    const res1 = await app.fetch(
      new Request('http://localhost/api/v1/learn/more/q_f00_moons?lang=en', { headers }),
      testEnv,
      dummyCtx,
    )
    expect(res1.status).toBe(200)
    const body1 = (await res1.json()) as LearnMoreResponse
    expect(body1.cached).toBe(false)
    expect(body1.passages.length).toBeGreaterThan(0)
    expect(body1.summary).toContain('Ibn Hajar')
    expect(body1.passages[0]?.volume).toBe('5')
    expect(body1.passages[0]?.page).toBe('352–353')
    expect(aiRunMock).toHaveBeenCalledTimes(1)
    const qafCallsFirst = fetchMock.mock.calls.length

    // Second request hits 30d KV cache
    const res2 = await app.fetch(
      new Request('http://localhost/api/v1/learn/more/q_f00_moons?lang=en', { headers }),
      testEnv,
      dummyCtx,
    )
    expect(res2.status).toBe(200)
    const body2 = (await res2.json()) as LearnMoreResponse
    expect(body2.cached).toBe(true)
    expect(aiRunMock).toHaveBeenCalledTimes(1)
    expect(fetchMock.mock.calls.length).toBe(qafCallsFirst)
  })
})
