import { env, exports } from 'cloudflare:workers'
import { describe, expect, it } from 'vitest'
import type {
  ApiErrorBody,
  GuestAuthResponse,
  IftarDetailResponse,
  IftarPublicSummary,
  IftarUpdatesResponse,
  SessionResponse,
} from '@shared/types'
import { createApiApp } from '../../worker/api/index'
import { setupTestDb } from './setup'

async function createUser(
  seekerKind: 'brother' | 'sister' | null,
  ramadanDay = 5,
): Promise<{ userId: number; headers: Record<string, string> }> {
  const res = await exports.default.fetch('http://localhost/api/v1/auth/guest', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ lang: 'en', tz: 'Africa/Addis_Ababa' }),
  })
  const guest = (await res.json()) as GuestAuthResponse
  const headers = {
    Authorization: `Bearer ${guest.token}`,
    'Content-Type': 'application/json',
  }

  await exports.default.fetch('http://localhost/api/v1/settings', {
    method: 'PUT',
    headers,
    body: JSON.stringify({ ramadan_preview_day: ramadanDay }),
  })

  if (seekerKind) {
    await exports.default.fetch('http://localhost/api/v1/me', {
      method: 'PATCH',
      headers,
      body: JSON.stringify({ seeker_kind: seekerKind }),
    })
  }

  return { userId: guest.user.id, headers }
}

describe('Iftar Together API', () => {
  it('enforces end-to-end host/guest privacy, audience matching, seat updates, and withdraw', async () => {
    await setupTestDb()
    const host = await createUser('sister', 5)
    const brother = await createUser('brother', 5)
    const sister = await createUser('sister', 5)

    // Host creates a sisters-only iftar with 2 seats
    const createRes = await exports.default.fetch('http://localhost/api/v1/iftars', {
      method: 'POST',
      headers: host.headers,
      body: JSON.stringify({
        hijriDay: 5,
        lat: 9.0005,
        lon: 38.7854,
        areaName: 'Bole, near Edna Mall',
        addressDetails: 'Floor 3 Apartment 7',
        placeKind: 'home',
        audience: 'sisters',
        seats: 2,
        notes: ['children', 'amharic'],
      }),
    })
    expect(createRes.status).toBe(201)
    const created = (await createRes.json()) as { iftar: IftarDetailResponse }
    const iftarId = created.iftar.id
    expect(created.iftar.lat).toBe(9.0005)
    expect(created.iftar.addressDetails).toBe('Floor 3 Apartment 7')
    expect(created.iftar.areaLat).toBe(9.0)
    expect(created.iftar.areaLon).toBe(38.79)

    // Brother searches nearby -> no exact place leaked, audience mismatched
    const brotherNearbyRes = await exports.default.fetch(
      'http://localhost/api/v1/iftars/nearby?lat=9.01&lon=38.79',
      { headers: brother.headers },
    )
    expect(brotherNearbyRes.status).toBe(200)
    const brotherNearbyText = await brotherNearbyRes.text()
    expect(brotherNearbyText).not.toContain('9.0005')
    expect(brotherNearbyText).not.toContain('38.7854')
    expect(brotherNearbyText).not.toContain('Floor 3 Apartment 7')
    const brotherNearby = JSON.parse(brotherNearbyText) as { iftars: IftarPublicSummary[] }
    const realItemForBrother = brotherNearby.iftars.find((i) => i.id === iftarId)!
    expect(realItemForBrother.joinAllowed).toBe(false)
    expect(realItemForBrother.joinDisabledReason).toBe('audience_mismatch')

    // Brother trying to ask -> 409 audience_mismatch
    const brotherReqRes = await exports.default.fetch(
      `http://localhost/api/v1/iftars/${iftarId}/requests`,
      {
        method: 'POST',
        headers: brother.headers,
        body: JSON.stringify({ people: 1 }),
      },
    )
    expect(brotherReqRes.status).toBe(409)
    expect(((await brotherReqRes.json()) as ApiErrorBody).error.code).toBe('audience_mismatch')

    // Brother reading detail -> STILL zero exact lat/lon/addressDetails
    const brotherDetailRes = await exports.default.fetch(
      `http://localhost/api/v1/iftars/${iftarId}`,
      { headers: brother.headers },
    )
    const brotherDetail = (await brotherDetailRes.json()) as { iftar: IftarDetailResponse }
    expect(brotherDetail.iftar.lat).toBeUndefined()
    expect(brotherDetail.iftar.lon).toBeUndefined()
    expect(brotherDetail.iftar.addressDetails).toBeUndefined()

    // Sister asks for 1 seat -> pending, exact place STILL hidden
    const sisterReqRes = await exports.default.fetch(
      `http://localhost/api/v1/iftars/${iftarId}/requests`,
      {
        method: 'POST',
        headers: sister.headers,
        body: JSON.stringify({ people: 1, note: 'student' }),
      },
    )
    expect(sisterReqRes.status).toBe(201)
    const sisterReq = (await sisterReqRes.json()) as { request: { id: string } }

    const pendingDetailRes = await exports.default.fetch(
      `http://localhost/api/v1/iftars/${iftarId}`,
      { headers: sister.headers },
    )
    const pendingDetail = (await pendingDetailRes.json()) as { iftar: IftarDetailResponse }
    expect(pendingDetail.iftar.myRequest?.status).toBe('pending')
    expect(pendingDetail.iftar.lat).toBeUndefined()
    expect(pendingDetail.iftar.addressDetails).toBeUndefined()

    // Host checks updates dot, then accepts
    const updatesRes = await exports.default.fetch('http://localhost/api/v1/iftars/updates', {
      headers: host.headers,
    })
    const updates = (await updatesRes.json()) as IftarUpdatesResponse
    expect(updates.unseenCount).toBe(1)

    const acceptRes = await exports.default.fetch(
      `http://localhost/api/v1/iftars/${iftarId}/requests/${sisterReq.request.id}/accept`,
      { method: 'POST', headers: host.headers },
    )
    expect(acceptRes.status).toBe(200)

    // Sister now sees exact coordinates + address details; seatsLeft = 1
    const acceptedDetailRes = await exports.default.fetch(
      `http://localhost/api/v1/iftars/${iftarId}`,
      { headers: sister.headers },
    )
    const acceptedDetail = (await acceptedDetailRes.json()) as { iftar: IftarDetailResponse }
    expect(acceptedDetail.iftar.myRequest?.status).toBe('accepted')
    expect(acceptedDetail.iftar.lat).toBe(9.0005)
    expect(acceptedDetail.iftar.lon).toBe(38.7854)
    expect(acceptedDetail.iftar.addressDetails).toBe('Floor 3 Apartment 7')
    expect(acceptedDetail.iftar.seatsLeft).toBe(1)

    // Editing date/place while someone is accepted -> 409 guests_already_accepted
    const editPlaceRes = await exports.default.fetch(`http://localhost/api/v1/iftars/${iftarId}`, {
      method: 'PATCH',
      headers: host.headers,
      body: JSON.stringify({ lat: 9.02 }),
    })
    expect(editPlaceRes.status).toBe(409)
    expect(((await editPlaceRes.json()) as ApiErrorBody).error.code).toBe('guests_already_accepted')

    // Sister withdraws -> seatsLeft returns to 2
    const withdrawRes = await exports.default.fetch(
      `http://localhost/api/v1/iftar-requests/${sisterReq.request.id}/withdraw`,
      { method: 'POST', headers: sister.headers },
    )
    expect(withdrawRes.status).toBe(200)

    const afterWithdraw = (await (
      await exports.default.fetch(`http://localhost/api/v1/iftars/${iftarId}`, {
        headers: sister.headers,
      })
    ).json()) as { iftar: IftarDetailResponse }
    expect(afterWithdraw.iftar.seatsLeft).toBe(2)
    expect(afterWithdraw.iftar.lat).toBeUndefined()
  })

  it('enforces hosting caps, area validation, request limits, and full seat conflicts', async () => {
    await setupTestDb()
    const noKindUser = await createUser(null, 5)
    const hostValidation = await createUser('brother', 5)
    const host = await createUser('brother', 5)
    const guest = await createUser('brother', 5)

    // Hosting without seekerKind -> 409 needs_seeker_kind
    const noKindRes = await exports.default.fetch('http://localhost/api/v1/iftars', {
      method: 'POST',
      headers: noKindUser.headers,
      body: JSON.stringify({
        hijriDay: 5,
        lat: 9.02,
        lon: 38.75,
        areaName: 'Piazza Center',
        placeKind: 'mosque',
        audience: 'anyone',
        seats: 2,
      }),
    })
    expect(noKindRes.status).toBe(409)
    expect(((await noKindRes.json()) as ApiErrorBody).error.code).toBe('needs_seeker_kind')

    // Invalid area name (phone digits > 3) -> 400 area_name_invalid, plus same-day duplicate -> 409 already_hosting_day
    const badAreaRes = await exports.default.fetch('http://localhost/api/v1/iftars', {
      method: 'POST',
      headers: hostValidation.headers,
      body: JSON.stringify({
        hijriDay: 5,
        lat: 9.02,
        lon: 38.75,
        areaName: 'Call 0911223344',
        placeKind: 'home',
        audience: 'anyone',
        seats: 2,
      }),
    })
    expect(badAreaRes.status).toBe(400)
    expect(((await badAreaRes.json()) as ApiErrorBody).error.code).toBe('area_name_invalid')

    const vDay5 = await exports.default.fetch('http://localhost/api/v1/iftars', {
      method: 'POST',
      headers: hostValidation.headers,
      body: JSON.stringify({
        hijriDay: 5,
        lat: 9.02,
        lon: 38.75,
        areaName: 'Kazanchis North',
        placeKind: 'home',
        audience: 'anyone',
        seats: 2,
      }),
    })
    expect(vDay5.status).toBe(201)

    const vDup = await exports.default.fetch('http://localhost/api/v1/iftars', {
      method: 'POST',
      headers: hostValidation.headers,
      body: JSON.stringify({
        hijriDay: 5,
        lat: 9.02,
        lon: 38.75,
        areaName: 'Kazanchis South',
        placeKind: 'home',
        audience: 'anyone',
        seats: 2,
      }),
    })
    expect(vDup.status).toBe(409)
    expect(((await vDup.json()) as ApiErrorBody).error.code).toBe('already_hosting_day')

    // Day 5 (1st upcoming) + Day 6 (2nd) + Day 7 (3rd -> 409 too_many_iftars)
    const d5 = await exports.default.fetch('http://localhost/api/v1/iftars', {
      method: 'POST',
      headers: host.headers,
      body: JSON.stringify({
        hijriDay: 5,
        lat: 9.02,
        lon: 38.75,
        areaName: 'Kazanchis',
        placeKind: 'home',
        audience: 'anyone',
        seats: 2,
      }),
    })
    expect(d5.status).toBe(201)
    const d5Body = (await d5.json()) as { iftar: IftarDetailResponse }

    const d6 = await exports.default.fetch('http://localhost/api/v1/iftars', {
      method: 'POST',
      headers: host.headers,
      body: JSON.stringify({
        hijriDay: 6,
        lat: 9.02,
        lon: 38.75,
        areaName: 'Kazanchis',
        placeKind: 'home',
        audience: 'anyone',
        seats: 1,
      }),
    })
    expect(d6.status).toBe(201)

    const d7 = await exports.default.fetch('http://localhost/api/v1/iftars', {
      method: 'POST',
      headers: host.headers,
      body: JSON.stringify({
        hijriDay: 7,
        lat: 9.02,
        lon: 38.75,
        areaName: 'Kazanchis',
        placeKind: 'home',
        audience: 'anyone',
        seats: 2,
      }),
    })
    expect(d7.status).toBe(409)
    expect(((await d7.json()) as ApiErrorBody).error.code).toBe('too_many_iftars')

    // Host own_iftar -> 409
    const ownReq = await exports.default.fetch(
      `http://localhost/api/v1/iftars/${d5Body.iftar.id}/requests`,
      {
        method: 'POST',
        headers: host.headers,
        body: JSON.stringify({ people: 1 }),
      },
    )
    expect(ownReq.status).toBe(409)
    expect(((await ownReq.json()) as ApiErrorBody).error.code).toBe('own_iftar')

    // Guest requests 3 people for 2 seats -> 409 iftar_full
    const fullReq = await exports.default.fetch(
      `http://localhost/api/v1/iftars/${d5Body.iftar.id}/requests`,
      {
        method: 'POST',
        headers: guest.headers,
        body: JSON.stringify({ people: 3 }),
      },
    )
    expect(fullReq.status).toBe(409)
    expect(((await fullReq.json()) as ApiErrorBody).error.code).toBe('iftar_full')

    // Valid request then duplicate -> 409 already_requested
    const okReq = await exports.default.fetch(
      `http://localhost/api/v1/iftars/${d5Body.iftar.id}/requests`,
      {
        method: 'POST',
        headers: guest.headers,
        body: JSON.stringify({ people: 1 }),
      },
    )
    expect(okReq.status).toBe(201)

    const dupReq = await exports.default.fetch(
      `http://localhost/api/v1/iftars/${d5Body.iftar.id}/requests`,
      {
        method: 'POST',
        headers: guest.headers,
        body: JSON.stringify({ people: 1 }),
      },
    )
    expect(dupReq.status).toBe(409)
    expect(((await dupReq.json()) as ApiErrorBody).error.code).toBe('already_requested')
  })

  it('hides an iftar at 3 distinct reports, supports admin restore, and enforces user blocks', async () => {
    await setupTestDb()
    const host = await createUser('brother', 5)
    const r1 = await createUser('brother', 5)
    const r2 = await createUser('brother', 5)
    const r3 = await createUser('brother', 5)

    const createRes = await exports.default.fetch('http://localhost/api/v1/iftars', {
      method: 'POST',
      headers: host.headers,
      body: JSON.stringify({
        hijriDay: 5,
        lat: 9.02,
        lon: 38.75,
        areaName: 'Arat Kilo Plaza',
        placeKind: 'restaurant',
        audience: 'anyone',
        seats: 5,
      }),
    })
    const { iftar } = (await createRes.json()) as { iftar: IftarDetailResponse }

    // Same reporter twice -> 409 already_reported
    const rep1 = await exports.default.fetch(`http://localhost/api/v1/iftars/${iftar.id}/report`, {
      method: 'POST',
      headers: r1.headers,
      body: JSON.stringify({ reason: 'fake' }),
    })
    expect(rep1.status).toBe(200)
    const rep1Dup = await exports.default.fetch(
      `http://localhost/api/v1/iftars/${iftar.id}/report`,
      {
        method: 'POST',
        headers: r1.headers,
        body: JSON.stringify({ reason: 'fake' }),
      },
    )
    expect(rep1Dup.status).toBe(409)
    expect(((await rep1Dup.json()) as ApiErrorBody).error.code).toBe('already_reported')

    // 2nd and 3rd reports -> hidden
    await exports.default.fetch(`http://localhost/api/v1/iftars/${iftar.id}/report`, {
      method: 'POST',
      headers: r2.headers,
      body: JSON.stringify({ reason: 'unsafe' }),
    })
    await exports.default.fetch(`http://localhost/api/v1/iftars/${iftar.id}/report`, {
      method: 'POST',
      headers: r3.headers,
      body: JSON.stringify({ reason: 'inappropriate' }),
    })

    const detailAfter3 = await exports.default.fetch(`http://localhost/api/v1/iftars/${iftar.id}`, {
      headers: r1.headers,
    })
    expect(detailAfter3.status).toBe(404)

    // Unauthenticated admin route -> 401
    const badAdmin = await exports.default.fetch('http://localhost/api/v1/admin/reports')
    expect(badAdmin.status).toBe(401)

    // Admin with valid X-Admin-Token restores the iftar
    const app = createApiApp()
    const adminEnv = { ...(env as unknown as Record<string, unknown>), ADMIN_TOKEN: 'test-adm' }
    const restoreRes = await app.fetch(
      new Request(`http://localhost/api/v1/admin/iftars/${iftar.id}/restore`, {
        method: 'POST',
        headers: { 'X-Admin-Token': 'test-adm' },
      }),
      adminEnv as never,
    )
    expect(restoreRes.status).toBe(200)

    const detailAfterRestore = await exports.default.fetch(
      `http://localhost/api/v1/iftars/${iftar.id}`,
      { headers: r1.headers },
    )
    expect(detailAfterRestore.status).toBe(200)

    // Block hides host's iftars and returns 409 blocked on direct request
    await exports.default.fetch(`http://localhost/api/v1/users/${host.userId}/block`, {
      method: 'POST',
      headers: r1.headers,
    })
    const blockedDetail = await exports.default.fetch(
      `http://localhost/api/v1/iftars/${iftar.id}`,
      { headers: r1.headers },
    )
    expect(blockedDetail.status).toBe(404)

    const blockedReq = await exports.default.fetch(
      `http://localhost/api/v1/iftars/${iftar.id}/requests`,
      {
        method: 'POST',
        headers: r1.headers,
        body: JSON.stringify({ people: 1 }),
      },
    )
    expect(blockedReq.status).toBe(409)
    expect(((await blockedReq.json()) as ApiErrorBody).error.code).toBe('blocked')
  })

  it('serves deterministic demo iftars without D1 writes and handles demo requests via KV', async () => {
    const db = await setupTestDb()
    await db.prepare('DELETE FROM iftars').run()
    const guest = await createUser('sister', 5)

    const nearbyRes = await exports.default.fetch(
      'http://localhost/api/v1/iftars/nearby?lat=9.02&lon=38.75',
      { headers: guest.headers },
    )
    expect(nearbyRes.status).toBe(200)
    const nearby = (await nearbyRes.json()) as { iftars: IftarPublicSummary[] }
    expect(nearby.iftars.length).toBeGreaterThanOrEqual(6)
    expect(nearby.iftars.every((i) => i.demo === true)).toBe(true)

    // No D1 rows written for demo iftars
    const dbCount = await db.prepare('SELECT COUNT(*) AS cnt FROM iftars').first<{ cnt: number }>()
    expect(dbCount?.cnt).toBe(0)

    // Ask to join an eligible demo iftar
    const openDemo = nearby.iftars.find((i) => i.joinAllowed && i.seatsLeft >= 1)!
    const askRes = await exports.default.fetch(
      `http://localhost/api/v1/iftars/${openDemo.id}/requests`,
      {
        method: 'POST',
        headers: guest.headers,
        body: JSON.stringify({ people: 1, note: 'travelling' }),
      },
    )
    expect(askRes.status).toBe(201)
    const askBody = (await askRes.json()) as {
      request: { status: string; demoAutoAcceptMs?: number }
    }
    expect(askBody.request.status).toBe('pending')
    expect(askBody.request.demoAutoAcceptMs).toBe(5000)

    // While pending, exact coordinates & addressDetails are NOT leaked
    const pendingDetailRes = await exports.default.fetch(
      `http://localhost/api/v1/iftars/${openDemo.id}`,
      { headers: guest.headers },
    )
    const pendingDetail = (await pendingDetailRes.json()) as { iftar: IftarDetailResponse }
    expect(pendingDetail.iftar.lat).toBeUndefined()
    expect(pendingDetail.iftar.addressDetails).toBeUndefined()

    // Also verify session response works cleanly
    const sessionRes = await exports.default.fetch('http://localhost/api/v1/session', {
      method: 'POST',
      headers: guest.headers,
      body: JSON.stringify({ tz: 'Africa/Addis_Ababa' }),
    })
    expect(sessionRes.status).toBe(200)
    const s = (await sessionRes.json()) as SessionResponse
    expect(s.unseenIftarUpdates).toBe(0)
  })

  it('returns 409 and leaves request pending when accepting with too few seats', async () => {
    await setupTestDb()
    const host = await createUser('brother', 5)
    const guest1 = await createUser('brother', 5)
    const guest2 = await createUser('brother', 5)

    const createRes = await exports.default.fetch('http://localhost/api/v1/iftars', {
      method: 'POST',
      headers: host.headers,
      body: JSON.stringify({
        hijriDay: 5,
        lat: 9.02,
        lon: 38.75,
        areaName: 'Bole Medhanialem',
        addressDetails: 'Gate B',
        placeKind: 'home',
        audience: 'anyone',
        seats: 2,
      }),
    })
    expect(createRes.status).toBe(201)
    const { iftar } = (await createRes.json()) as { iftar: IftarDetailResponse }

    // Guest 1 requests 1 seat, Guest 2 requests 2 seats while both seats are open
    const req1Res = await exports.default.fetch(
      `http://localhost/api/v1/iftars/${iftar.id}/requests`,
      {
        method: 'POST',
        headers: guest1.headers,
        body: JSON.stringify({ people: 1 }),
      },
    )
    expect(req1Res.status).toBe(201)
    const req1 = (await req1Res.json()) as { request: { id: string } }

    const req2Res = await exports.default.fetch(
      `http://localhost/api/v1/iftars/${iftar.id}/requests`,
      {
        method: 'POST',
        headers: guest2.headers,
        body: JSON.stringify({ people: 2 }),
      },
    )
    expect(req2Res.status).toBe(201)
    const req2 = (await req2Res.json()) as { request: { id: string } }

    // Accepting guest 1 takes 1 seat, leaving only 1 seat
    const accept1Res = await exports.default.fetch(
      `http://localhost/api/v1/iftars/${iftar.id}/requests/${req1.request.id}/accept`,
      { method: 'POST', headers: host.headers },
    )
    expect(accept1Res.status).toBe(200)

    // Accepting guest 2 (2 people) with only 1 seat left -> 409 iftar_full
    const accept2Res = await exports.default.fetch(
      `http://localhost/api/v1/iftars/${iftar.id}/requests/${req2.request.id}/accept`,
      { method: 'POST', headers: host.headers },
    )
    expect(accept2Res.status).toBe(409)
    expect(((await accept2Res.json()) as ApiErrorBody).error.code).toBe('iftar_full')

    // Guest 2's request stays pending and exact details remain hidden; seatsTaken stays 1
    const guest2DetailRes = await exports.default.fetch(
      `http://localhost/api/v1/iftars/${iftar.id}`,
      { headers: guest2.headers },
    )
    const guest2Detail = (await guest2DetailRes.json()) as { iftar: IftarDetailResponse }
    expect(guest2Detail.iftar.myRequest?.status).toBe('pending')
    expect(guest2Detail.iftar.seatsTaken).toBe(1)
    expect(guest2Detail.iftar.seatsLeft).toBe(1)
    expect(guest2Detail.iftar.lat).toBeUndefined()
    expect(guest2Detail.iftar.addressDetails).toBeUndefined()

    const hostDetailRes = await exports.default.fetch(
      `http://localhost/api/v1/iftars/${iftar.id}`,
      { headers: host.headers },
    )
    const hostDetail = (await hostDetailRes.json()) as { iftar: IftarDetailResponse }
    const req2HostView = hostDetail.iftar.requests?.find((r) => r.id === req2.request.id)
    expect(req2HostView?.status).toBe('pending')
  })

  it('keeps nearby response identical when exact spot moves inside the same area cell', async () => {
    await setupTestDb()
    const hostDistance = await createUser('brother', 5)
    const hostIncludedEdge = await createUser('brother', 5)
    const hostExcludedEdge = await createUser('brother', 5)
    const viewer = await createUser('brother', 5)

    // 1. Inside 10 km: exact spot moves within cell (9.04, 38.75) across the 2.5 km rounding threshold
    const c1 = await exports.default.fetch('http://localhost/api/v1/iftars', {
      method: 'POST',
      headers: hostDistance.headers,
      body: JSON.stringify({
        hijriDay: 5,
        lat: 9.0352,
        lon: 38.7501,
        areaName: 'Cell Distance Test',
        placeKind: 'home',
        audience: 'anyone',
        seats: 2,
      }),
    })
    expect(c1.status).toBe(201)
    const iftar1 = ((await c1.json()) as { iftar: IftarDetailResponse }).iftar
    expect(iftar1.areaLat).toBe(9.04)
    expect(iftar1.areaLon).toBe(38.75)

    // 2. Radius boundary (viewer at 8.994, 38.75): area 9.08 is ~9.56 km (included),
    // even if exact lat moves from 9.0752 (~9.03 km) to 9.0848 (~10.10 km)
    const c2 = await exports.default.fetch('http://localhost/api/v1/iftars', {
      method: 'POST',
      headers: hostIncludedEdge.headers,
      body: JSON.stringify({
        hijriDay: 6,
        lat: 9.0752,
        lon: 38.7501,
        areaName: 'Boundary Included',
        placeKind: 'mosque',
        audience: 'anyone',
        seats: 3,
      }),
    })
    expect(c2.status).toBe(201)
    const iftar2 = ((await c2.json()) as { iftar: IftarDetailResponse }).iftar
    expect(iftar2.areaLat).toBe(9.08)

    // 3. Radius boundary (viewer at 9.00, 38.75): area 9.09 is ~10.01 km (excluded),
    // even when exact lat is 9.0852 (~9.47 km <= 10 km) inside the same cell (9.09, 38.75)
    const c3 = await exports.default.fetch('http://localhost/api/v1/iftars', {
      method: 'POST',
      headers: hostExcludedEdge.headers,
      body: JSON.stringify({
        hijriDay: 6,
        lat: 9.0852,
        lon: 38.7501,
        areaName: 'Boundary Excluded',
        placeKind: 'mosque',
        audience: 'anyone',
        seats: 3,
      }),
    })
    expect(c3.status).toBe(201)
    const iftar3 = ((await c3.json()) as { iftar: IftarDetailResponse }).iftar
    expect(iftar3.areaLat).toBe(9.09)

    const beforeDistRes = await exports.default.fetch(
      'http://localhost/api/v1/iftars/nearby?lat=9.02&lon=38.75',
      { headers: viewer.headers },
    )
    expect(beforeDistRes.status).toBe(200)
    const beforeDistBody = (await beforeDistRes.json()) as {
      date: string
      iftars: IftarPublicSummary[]
    }
    expect(beforeDistBody.iftars.find((i) => i.id === iftar1.id)?.distanceKm).toBe(2)

    const beforeEdgeIncRes = await exports.default.fetch(
      `http://localhost/api/v1/iftars/nearby?lat=8.994&lon=38.75&date=${iftar2.date}`,
      { headers: viewer.headers },
    )
    const beforeEdgeInc = (await beforeEdgeIncRes.json()) as {
      date: string
      iftars: IftarPublicSummary[]
    }
    expect(beforeEdgeInc.iftars.some((i) => i.id === iftar2.id)).toBe(true)

    const beforeEdgeExcRes = await exports.default.fetch(
      `http://localhost/api/v1/iftars/nearby?lat=9.00&lon=38.75&date=${iftar3.date}`,
      { headers: viewer.headers },
    )
    const beforeEdgeExc = (await beforeEdgeExcRes.json()) as {
      date: string
      iftars: IftarPublicSummary[]
    }
    expect(beforeEdgeExc.iftars.some((i) => i.id === iftar3.id)).toBe(false)

    // Move exact spots inside their respective same area cells
    const p1 = await exports.default.fetch(`http://localhost/api/v1/iftars/${iftar1.id}`, {
      method: 'PATCH',
      headers: hostDistance.headers,
      body: JSON.stringify({ lat: 9.0448, lon: 38.7548 }),
    })
    expect(p1.status).toBe(200)

    const p2 = await exports.default.fetch(`http://localhost/api/v1/iftars/${iftar2.id}`, {
      method: 'PATCH',
      headers: hostIncludedEdge.headers,
      body: JSON.stringify({ lat: 9.0848, lon: 38.7548 }),
    })
    expect(p2.status).toBe(200)

    const p3 = await exports.default.fetch(`http://localhost/api/v1/iftars/${iftar3.id}`, {
      method: 'PATCH',
      headers: hostExcludedEdge.headers,
      body: JSON.stringify({ lat: 9.0948, lon: 38.7548 }),
    })
    expect(p3.status).toBe(200)

    const afterDistBody = (await (
      await exports.default.fetch('http://localhost/api/v1/iftars/nearby?lat=9.02&lon=38.75', {
        headers: viewer.headers,
      })
    ).json()) as { date: string; iftars: IftarPublicSummary[] }
    expect(afterDistBody).toEqual(beforeDistBody)

    const afterEdgeInc = (await (
      await exports.default.fetch(
        `http://localhost/api/v1/iftars/nearby?lat=8.994&lon=38.75&date=${iftar2.date}`,
        { headers: viewer.headers },
      )
    ).json()) as { date: string; iftars: IftarPublicSummary[] }
    expect(afterEdgeInc).toEqual(beforeEdgeInc)

    const afterEdgeExc = (await (
      await exports.default.fetch(
        `http://localhost/api/v1/iftars/nearby?lat=9.00&lon=38.75&date=${iftar3.date}`,
        { headers: viewer.headers },
      )
    ).json()) as { date: string; iftars: IftarPublicSummary[] }
    expect(afterEdgeExc).toEqual(beforeEdgeExc)
  })
})
