import { env, exports } from 'cloudflare:workers'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { GuestAuthResponse } from '@shared/types'
import { createApiApp } from '../../worker/api/index'
import { dispatchPushNotification, runScheduledPushReminders } from '../../worker/jobs/push'
import { setupTestDb } from './setup'

const dummyCtx = {
  waitUntil() {},
  passThroughOnException() {},
} as unknown as ExecutionContext

function toB64Url(bytes: Uint8Array): string {
  let s = ''
  for (let i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]!)
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '')
}

async function generateVapidPair(): Promise<{ publicKey: string; privateKey: string }> {
  const pair = (await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, [
    'sign',
    'verify',
  ])) as CryptoKeyPair
  const rawPub = new Uint8Array(
    (await crypto.subtle.exportKey('raw', pair.publicKey)) as ArrayBuffer,
  )
  const jwkPriv = (await crypto.subtle.exportKey('jwk', pair.privateKey)) as JsonWebKey
  return {
    publicKey: toB64Url(rawPub),
    privateKey: jwkPriv.d!,
  }
}

describe('Web Push reminders API and scheduler', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('subscribes, serves /push/latest, enforces quiet hours and 2/day cap, and cleans up 410s', async () => {
    const db = await setupTestDb()
    const vapid = await generateVapidPair()
    const testEnv = {
      ...env,
      VAPID_PUBLIC_KEY: vapid.publicKey,
      VAPID_PRIVATE_KEY: vapid.privateKey,
    }
    const app = createApiApp()

    const authRes = await exports.default.fetch('http://localhost/api/v1/auth/guest', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ lang: 'en', tz: 'UTC' }),
    })
    const guest = (await authRes.json()) as GuestAuthResponse
    const headers = {
      Authorization: `Bearer ${guest.token}`,
      'Content-Type': 'application/json',
    }

    const endpoint = 'https://push.example.com/sub/abc123'
    const subRes = await app.fetch(
      new Request('http://localhost/api/v1/push/subscribe', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          endpoint,
          keys: {
            p256dh: 'BOr7jQexampleKeyWithSufficientLengthForValidation12345',
            auth: 'authSecret123',
          },
        }),
      }),
      testEnv,
      dummyCtx,
    )
    expect(subRes.status).toBe(200)

    await exports.default.fetch('http://localhost/api/v1/settings', {
      method: 'PUT',
      headers,
      body: JSON.stringify({ reminder_hour: 19 }),
    })

    const fetchMock = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue(new Response('', { status: 201 }))

    // Quiet hour (23:00 UTC) -> sends 0
    const quietSent = await runScheduledPushReminders(testEnv, new Date('2026-12-10T23:05:00Z'))
    expect(quietSent).toBe(0)

    // Matching reminder hour (19:05 UTC) -> sends 1 with VAPID Authorization header
    const activeSent = await runScheduledPushReminders(testEnv, new Date('2026-12-10T19:05:00Z'))
    expect(activeSent).toBe(1)
    expect(fetchMock).toHaveBeenCalledTimes(1)
    const sentReqHeaders = fetchMock.mock.calls[0]?.[1]?.headers as Record<string, string>
    expect(sentReqHeaders.Authorization).toMatch(/^vapid t=.*k=/)

    // /push/latest returns notification details for SW without bearer auth via endpoint
    const latestRes = await app.fetch(
      new Request(`http://localhost/api/v1/push/latest?endpoint=${encodeURIComponent(endpoint)}`),
      testEnv,
      dummyCtx,
    )
    expect(latestRes.status).toBe(200)
    const latestBody = (await latestRes.json()) as { title: string; body: string; url: string }
    expect(latestBody.title).toBe('Tazkiyah')
    expect(latestBody.url).toBe('/learn')

    // Second message allowed (streak_nudge), third blocked by 2/day cap
    const secondOk = await dispatchPushNotification(testEnv, {
      userId: guest.user.id,
      messageKey: 'streak_nudge',
      localDate: '2026-12-10',
      title: 'Tazkiyah',
      body: 'Keep your streak going today.',
      url: '/',
    })
    expect(secondOk).toBe(true)

    const thirdBlocked = await dispatchPushNotification(testEnv, {
      userId: guest.user.id,
      messageKey: 'iftar_req',
      localDate: '2026-12-10',
      title: 'Tazkiyah',
      body: 'Iftar request update.',
      url: '/together',
    })
    expect(thirdBlocked).toBe(false)

    // 410 Gone deletes subscription
    fetchMock.mockResolvedValueOnce(new Response('gone', { status: 410 }))
    await dispatchPushNotification(testEnv, {
      userId: guest.user.id,
      messageKey: 'next_day',
      localDate: '2026-12-11',
      title: 'Tazkiyah',
      body: 'Next day.',
      url: '/',
    })
    const remaining = await db
      .prepare('SELECT COUNT(*) AS cnt FROM push_subscriptions WHERE endpoint = ?1')
      .bind(endpoint)
      .first<{ cnt: number }>()
    expect(remaining?.cnt).toBe(0)
  })
})
