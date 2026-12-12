import { env, exports } from 'cloudflare:workers'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { GuestAuthResponse } from '@shared/types'
import { createApiApp } from '../../worker/api/index'
import { openToken } from '../../worker/services/quranAuth'
import { setupTestDb } from './setup'

const dummyCtx = {
  waitUntil() {},
  passThroughOnException() {},
} as unknown as ExecutionContext

function makeUnsignedIdToken(sub: string, name: string): string {
  const header = btoa(JSON.stringify({ alg: 'none' })).replace(/=/g, '')
  const payload = btoa(JSON.stringify({ sub, name, email: 'ignored@example.com' })).replace(
    /=/g,
    '',
  )
  return `${header}.${payload}.sig`
}

describe('Quran ID OAuth flow', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('returns 503 quran_id_off when QF credentials are not set', async () => {
    await setupTestDb()
    const res = await exports.default.fetch('http://localhost/api/v1/auth/quran/start?json=1')
    expect(res.status).toBe(503)
    const body = (await res.json()) as { error: { code: string } }
    expect(body.error.code).toBe('quran_id_off')
  })

  it('completes PKCE start -> callback -> seal token -> one-time finish -> disconnect', async () => {
    const db = await setupTestDb()
    const app = createApiApp()
    const testEnv = {
      ...env,
      APP_URL: 'https://the-tazkiyah.weamv3.workers.dev',
      QF_CLIENT_ID: 'qf_client_123',
      QF_CLIENT_SECRET: 'qf_secret_456',
      QF_ENV: 'prelive',
    }

    const startRes = await app.fetch(
      new Request('http://localhost/api/v1/auth/quran/start?json=1'),
      testEnv,
      dummyCtx,
    )
    expect(startRes.status).toBe(200)
    const { url } = (await startRes.json()) as { url: string }
    const authUrl = new URL(url)
    expect(authUrl.origin).toBe('https://prelive-oauth2.quran.com')
    const state = authUrl.searchParams.get('state')!
    expect(authUrl.searchParams.get('code_challenge_method')).toBe('S256')

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const target =
        typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url
      if (target.includes('/oauth2/token')) {
        return new Response(
          JSON.stringify({
            access_token: 'qf_access_secret_token',
            refresh_token: 'qf_refresh_secret_token',
            expires_in: 3600,
            id_token: makeUnsignedIdToken('qf_sub_99', 'Zayd Reader'),
          }),
          { status: 200 },
        )
      }
      if (target.includes('/oauth2/revoke')) {
        return new Response('', { status: 200 })
      }
      return new Response('', { status: 404 })
    })

    const cbRes = await app.fetch(
      new Request(
        `http://localhost/api/v1/auth/quran/callback?code=ext_code_1&state=${encodeURIComponent(state)}`,
      ),
      testEnv,
      dummyCtx,
    )
    expect(cbRes.status).toBe(302)
    const loc = new URL(cbRes.headers.get('Location')!)
    // Started on localhost, so the user is sent back to localhost, not to APP_URL.
    expect(loc.origin).toBe('http://localhost')
    expect(new URL(url).searchParams.get('redirect_uri')).toBe(
      'https://the-tazkiyah.weamv3.workers.dev/api/v1/auth/quran/callback',
    )
    expect(loc.pathname).toBe('/auth/done')
    const oneTimeCode = loc.searchParams.get('code')!

    // Verify stored token in DB is sealed (not plaintext) and unseals properly
    const linkRow = await db
      .prepare('SELECT access_token, name FROM quran_links WHERE sub = ?1')
      .bind('qf_sub_99')
      .first<{ access_token: string; name: string }>()
    expect(linkRow?.name).toBe('Zayd Reader')
    expect(linkRow?.access_token).not.toContain('qf_access_secret_token')
    expect(await openToken('qf_secret_456', linkRow!.access_token)).toBe('qf_access_secret_token')

    // Finish exchanges one-time code once and rejects replay
    const finRes = await app.fetch(
      new Request('http://localhost/api/v1/auth/quran/finish', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code: oneTimeCode }),
      }),
      testEnv,
      dummyCtx,
    )
    expect(finRes.status).toBe(200)
    const finBody = (await finRes.json()) as GuestAuthResponse
    expect(finBody.user.displayName).toBe('Zayd Reader')

    const replayRes = await app.fetch(
      new Request('http://localhost/api/v1/auth/quran/finish', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code: oneTimeCode }),
      }),
      testEnv,
      dummyCtx,
    )
    expect(replayRes.status).toBe(400)

    // Disconnect deletes link & resets name_mode
    const delRes = await app.fetch(
      new Request('http://localhost/api/v1/auth/quran', {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${finBody.token}` },
      }),
      testEnv,
      dummyCtx,
    )
    expect(delRes.status).toBe(204)
    const remaining = await db
      .prepare('SELECT COUNT(*) AS cnt FROM quran_links WHERE sub = ?1')
      .bind('qf_sub_99')
      .first<{ cnt: number }>()
    expect(remaining?.cnt).toBe(0)
  })
})
