import { exports } from 'cloudflare:workers'
import { describe, expect, it } from 'vitest'
import type {
  CircleDetailResponse,
  CircleInvitePreview,
  CircleNearbyItem,
  CircleSummary,
  GuestAuthResponse,
} from '@shared/types'
import { setupTestDb } from './setup'

async function createHeaders(): Promise<{ userId: number; headers: Record<string, string> }> {
  const res = await exports.default.fetch('http://localhost/api/v1/auth/guest', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ lang: 'en', tz: 'UTC' }),
  })
  const guest = (await res.json()) as GuestAuthResponse
  return {
    userId: guest.user.id,
    headers: {
      Authorization: `Bearer ${guest.token}`,
      'Content-Type': 'application/json',
    },
  }
}

describe('Circles API', () => {
  it('supports create, invite preview, join, board privacy, owner tools, and ownership handoff', async () => {
    await setupTestDb()
    const owner = await createHeaders()
    const member1 = await createHeaders()
    const member2 = await createHeaders()

    const createRes = await exports.default.fetch('http://localhost/api/v1/circles', {
      method: 'POST',
      headers: owner.headers,
      body: JSON.stringify({ name: 'Fajr Companions', purpose: 'friends' }),
    })
    expect(createRes.status).toBe(201)
    const created = ((await createRes.json()) as { circle: CircleDetailResponse }).circle
    expect(created.isOwner).toBe(true)
    expect(created.inviteCode).toBeTruthy()
    const firstCode = created.inviteCode!

    // Member previews invite & joins
    const prevRes = await exports.default.fetch(
      `http://localhost/api/v1/circles/invite/${firstCode}`,
      { headers: member1.headers },
    )
    expect(prevRes.status).toBe(200)
    const preview = (await prevRes.json()) as CircleInvitePreview
    expect(preview.name).toBe('Fajr Companions')
    expect(preview.alreadyMember).toBe(false)

    const joinRes = await exports.default.fetch('http://localhost/api/v1/circles/join', {
      method: 'POST',
      headers: member1.headers,
      body: JSON.stringify({ code: firstCode }),
    })
    expect(joinRes.status).toBe(200)
    const memberBoard = ((await joinRes.json()) as { circle: CircleDetailResponse }).circle
    expect(memberBoard.isOwner).toBe(false)
    expect(memberBoard.inviteCode).toBeNull()
    expect(memberBoard.memberCount).toBe(2)

    // Rotate invite invalidates old code
    const rotRes = await exports.default.fetch(
      `http://localhost/api/v1/circles/${created.id}/invite`,
      { method: 'POST', headers: owner.headers },
    )
    const { inviteCode: rotatedCode } = (await rotRes.json()) as { inviteCode: string }
    expect(rotatedCode).not.toBe(firstCode)

    const staleJoin = await exports.default.fetch('http://localhost/api/v1/circles/join', {
      method: 'POST',
      headers: member2.headers,
      body: JSON.stringify({ code: firstCode }),
    })
    expect(staleJoin.status).toBe(404)

    await exports.default.fetch('http://localhost/api/v1/circles/join', {
      method: 'POST',
      headers: member2.headers,
      body: JSON.stringify({ code: rotatedCode }),
    })

    // Non-owner cannot rename
    const forbidRename = await exports.default.fetch(
      `http://localhost/api/v1/circles/${created.id}`,
      {
        method: 'PATCH',
        headers: member1.headers,
        body: JSON.stringify({ name: 'Hijacked' }),
      },
    )
    expect(forbidRename.status).toBe(403)

    // Owner deletes account -> ownership transfers to earliest member (member1)
    const delMe = await exports.default.fetch('http://localhost/api/v1/me', {
      method: 'DELETE',
      headers: owner.headers,
    })
    expect(delMe.status).toBe(204)

    const listMember1 = (await (
      await exports.default.fetch('http://localhost/api/v1/circles', { headers: member1.headers })
    ).json()) as { circles: CircleSummary[] }
    expect(listMember1.circles).toHaveLength(1)
    expect(listMember1.circles[0]?.isOwner).toBe(true)
    expect(listMember1.circles[0]?.memberCount).toBe(2)

    // Both remaining members leave -> circle deleted when last leaves
    await exports.default.fetch(`http://localhost/api/v1/circles/${created.id}/leave`, {
      method: 'POST',
      headers: member1.headers,
    })
    const m2Leave = await exports.default.fetch(
      `http://localhost/api/v1/circles/${created.id}/leave`,
      {
        method: 'POST',
        headers: member2.headers,
      },
    )
    expect(m2Leave.status).toBe(204)

    const gone = await exports.default.fetch(
      `http://localhost/api/v1/circles/invite/${rotatedCode}`,
      { headers: member1.headers },
    )
    expect(gone.status).toBe(404)
  })

  it('enforces 5-circle per user cap', async () => {
    await setupTestDb()
    const u = await createHeaders()

    for (let i = 1; i <= 5; i++) {
      const r = await exports.default.fetch('http://localhost/api/v1/circles', {
        method: 'POST',
        headers: u.headers,
        body: JSON.stringify({ name: `Circle ${i}`, purpose: 'friends' }),
      })
      expect(r.status).toBe(201)
    }

    const sixth = await exports.default.fetch('http://localhost/api/v1/circles', {
      method: 'POST',
      headers: u.headers,
      body: JSON.stringify({ name: 'Circle 6', purpose: 'class' }),
    })
    expect(sixth.status).toBe(409)
  })

  it('supports nearby discovery for friends/class circles, blocks family discovery, and handles join requests', async () => {
    await setupTestDb()
    const owner = await createHeaders()
    const seeker = await createHeaders()

    const classRes = await exports.default.fetch('http://localhost/api/v1/circles', {
      method: 'POST',
      headers: owner.headers,
      body: JSON.stringify({ name: 'Addis Quran Class', purpose: 'class' }),
    })
    const classCircle = ((await classRes.json()) as { circle: CircleDetailResponse }).circle

    const familyRes = await exports.default.fetch('http://localhost/api/v1/circles', {
      method: 'POST',
      headers: owner.headers,
      body: JSON.stringify({ name: 'Family Home', purpose: 'family' }),
    })
    const familyCircle = ((await familyRes.json()) as { circle: CircleDetailResponse }).circle

    // Family cannot be made discoverable
    const badFamily = await exports.default.fetch(
      `http://localhost/api/v1/circles/${familyCircle.id}/nearby`,
      {
        method: 'PUT',
        headers: owner.headers,
        body: JSON.stringify({ on: true, location: { lat: 9.01, lon: 38.75 } }),
      },
    )
    expect(badFamily.status).toBe(400)

    const goodNear = await exports.default.fetch(
      `http://localhost/api/v1/circles/${classCircle.id}/nearby`,
      {
        method: 'PUT',
        headers: owner.headers,
        body: JSON.stringify({ on: true, location: { lat: 9.0123, lon: 38.7567 } }),
      },
    )
    expect(goodNear.status).toBe(200)

    // Seeker finds nearby circles with no coordinates returned
    const nearbyRes = await exports.default.fetch(
      'http://localhost/api/v1/circles/nearby?lat=9.01&lon=38.75',
      { headers: seeker.headers },
    )
    expect(nearbyRes.status).toBe(200)
    const nearbyBody = (await nearbyRes.json()) as { circles: CircleNearbyItem[] }
    expect(nearbyBody.circles).toHaveLength(1)
    expect(nearbyBody.circles[0]?.name).toBe('Addis Quran Class')
    expect('lat' in nearbyBody.circles[0]!).toBe(false)

    // Ask to join + owner sees request & approves
    const reqRes = await exports.default.fetch(
      `http://localhost/api/v1/circles/${classCircle.id}/request`,
      { method: 'POST', headers: seeker.headers },
    )
    expect(reqRes.status).toBe(200)

    const ownerBoard = (
      (await (
        await exports.default.fetch(`http://localhost/api/v1/circles/${classCircle.id}`, {
          headers: owner.headers,
        })
      ).json()) as { circle: CircleDetailResponse }
    ).circle
    expect(ownerBoard.pendingRequests).toHaveLength(1)

    const approveRes = await exports.default.fetch(
      `http://localhost/api/v1/circles/${classCircle.id}/requests/${seeker.userId}/approve`,
      { method: 'POST', headers: owner.headers },
    )
    expect(approveRes.status).toBe(204)

    const seekerBoard = (
      (await (
        await exports.default.fetch(`http://localhost/api/v1/circles/${classCircle.id}`, {
          headers: seeker.headers,
        })
      ).json()) as { circle: CircleDetailResponse }
    ).circle
    expect(seekerBoard.memberCount).toBe(2)
  })

  it('lets members encourage each other once a day, within the daily cap', async () => {
    await setupTestDb()
    const owner = await createHeaders()
    const others = await Promise.all([1, 2, 3, 4].map(() => createHeaders()))
    const circle = (
      (await (
        await exports.default.fetch('http://localhost/api/v1/circles', {
          method: 'POST',
          headers: owner.headers,
          body: JSON.stringify({ name: 'Iftar Table', purpose: 'friends' }),
        })
      ).json()) as { circle: CircleDetailResponse }
    ).circle
    for (const o of others) {
      await exports.default.fetch('http://localhost/api/v1/circles/join', {
        method: 'POST',
        headers: o.headers,
        body: JSON.stringify({ code: circle.inviteCode }),
      })
    }
    const encourage = (from: Record<string, string>, recipientId: number) =>
      exports.default.fetch(`http://localhost/api/v1/circles/${circle.id}/encourage`, {
        method: 'POST',
        headers: from,
        body: JSON.stringify({ recipientId, phraseId: 'keep_going' }),
      })

    expect((await encourage(owner.headers, owner.userId)).status).toBe(400)
    expect((await encourage(others[0]!.headers, owner.userId)).status).toBe(200)
    const again = await encourage(others[0]!.headers, owner.userId)
    expect(again.status).toBe(409)
    expect(((await again.json()) as { error: { code: string } }).error.code).toBe(
      'already_encouraged',
    )
    expect((await encourage(others[1]!.headers, owner.userId)).status).toBe(200)
    expect((await encourage(others[2]!.headers, owner.userId)).status).toBe(200)
    const full = await encourage(others[3]!.headers, owner.userId)
    expect(((await full.json()) as { error: { code: string } }).error.code).toBe('inbox_full')

    const board = (
      (await (
        await exports.default.fetch(`http://localhost/api/v1/circles/${circle.id}`, {
          headers: owner.headers,
        })
      ).json()) as { circle: CircleDetailResponse }
    ).circle
    expect(board.encouragements).toHaveLength(3)
    expect(board.encouragements[0]!.phraseId).toBe('keep_going')
    expect(board.members.find((m) => m.isMe)!.inboxFull).toBe(true)
  })

  it('hides a nearby circle after enough reports and never from the reporter twice', async () => {
    await setupTestDb()
    const owner = await createHeaders()
    const circle = (
      (await (
        await exports.default.fetch('http://localhost/api/v1/circles', {
          method: 'POST',
          headers: owner.headers,
          body: JSON.stringify({ name: 'Study Night', purpose: 'class' }),
        })
      ).json()) as { circle: CircleDetailResponse }
    ).circle
    await exports.default.fetch(`http://localhost/api/v1/circles/${circle.id}/nearby`, {
      method: 'PUT',
      headers: owner.headers,
      body: JSON.stringify({ on: true, location: { lat: 9.01, lon: 38.75 } }),
    })
    const nearby = async (h: Record<string, string>) =>
      (
        (await (
          await exports.default.fetch('http://localhost/api/v1/circles/nearby?lat=9.01&lon=38.75', {
            headers: h,
          })
        ).json()) as { circles: CircleNearbyItem[] }
      ).circles.filter((x) => x.id === circle.id).length
    const report = (h: Record<string, string>) =>
      exports.default.fetch(`http://localhost/api/v1/circles/${circle.id}/report`, {
        method: 'POST',
        headers: h,
      })

    expect((await report(owner.headers)).status).toBe(400)
    const reporters = await Promise.all([1, 2, 3].map(() => createHeaders()))
    const bystander = await createHeaders()
    expect((await report(reporters[0]!.headers)).status).toBe(200)
    expect(await nearby(reporters[0]!.headers)).toBe(0)
    expect(await nearby(bystander.headers)).toBe(1)
    await report(reporters[1]!.headers)
    await report(reporters[2]!.headers)
    expect(await nearby(bystander.headers)).toBe(0)
  })
})
