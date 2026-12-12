import { env, exports } from 'cloudflare:workers'
import { describe, expect, it } from 'vitest'
import type {
  ClaimSeasonsResponse,
  GuestAuthResponse,
  LeaderboardTotalResponse,
  LeagueResponse,
  SessionResponse,
} from '@shared/types'
import { ANSWERS_BY_QUESTION_ID, LESSON_QUESTIONS } from '../../worker/generated/answers'
import { refreshAllTimeLeaderboard, rolloverClosingSeasons } from '../../worker/jobs/leagues'
import { setupTestDb } from './setup'

async function createUser(lang: 'en' | 'am' | 'ar' = 'en'): Promise<{
  userId: number
  headers: Record<string, string>
}> {
  const res = await exports.default.fetch('http://localhost/api/v1/auth/guest', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ lang, tz: 'UTC' }),
  })
  const guest = (await res.json()) as GuestAuthResponse
  const headers = {
    Authorization: `Bearer ${guest.token}`,
    'Content-Type': 'application/json',
  }
  await exports.default.fetch('http://localhost/api/v1/me', {
    method: 'PATCH',
    headers,
    body: JSON.stringify({ onboarded: true }),
  })
  return { userId: guest.user.id, headers }
}

describe('Leagues and all-time leaderboard API', () => {
  it('assigns cohort on first XP, returns cohort rows, and caches top-50 leaderboard', async () => {
    const db = await setupTestDb()
    const u1 = await createUser('en')
    const u2 = await createUser('en')

    const qIds = LESSON_QUESTIONS.f00_l1!
    for (const questionId of qIds) {
      await exports.default.fetch('http://localhost/api/v1/learn/answer', {
        method: 'POST',
        headers: u1.headers,
        body: JSON.stringify({
          questionId,
          choiceId: ANSWERS_BY_QUESTION_ID[questionId]!,
          attempt: 1,
        }),
      })
    }
    const answers = qIds.map((questionId) => ({
      questionId,
      choiceId: ANSWERS_BY_QUESTION_ID[questionId]!,
      attempts: 1,
    }))

    const completeRes = await exports.default.fetch(
      'http://localhost/api/v1/learn/lessons/f00_l1/complete',
      {
        method: 'POST',
        headers: u1.headers,
        body: JSON.stringify({ answers }),
      },
    )
    expect(completeRes.status).toBe(200)

    const checkinRes = await exports.default.fetch('http://localhost/api/v1/checkin', {
      method: 'POST',
      headers: u2.headers,
      body: JSON.stringify({ habits: ['fajr', 'dhuhr', 'asr', 'maghrib', 'isha'] }),
    })
    expect(checkinRes.status).toBe(200)

    const lRes = await exports.default.fetch('http://localhost/api/v1/league', {
      headers: u1.headers,
    })
    expect(lRes.status).toBe(200)
    const lBody = (await lRes.json()) as LeagueResponse
    expect(lBody.tier).toBe(1)
    expect(lBody.tierKey).toBe('seed')
    expect(lBody.cohortSize).toBe(2)
    expect(lBody.myRank).toBe(1)
    expect(lBody.rows[0]?.isMe).toBe(true)

    await refreshAllTimeLeaderboard(db, env.KV)
    const lbRes = await exports.default.fetch('http://localhost/api/v1/leaderboard/total', {
      headers: u2.headers,
    })
    expect(lbRes.status).toBe(200)
    const lbBody = (await lbRes.json()) as LeaderboardTotalResponse
    expect(lbBody.entries.length).toBeGreaterThanOrEqual(2)
    expect(lbBody.myRank).toBe(2)
  })

  it('rolls over closing seasons, awards podium trophies & freezes, and claims idempotently', async () => {
    const db = await setupTestDb()
    const winner = await createUser('en')

    // Seed a closing season with a 10-person cohort where winner is rank 1 with 150 XP
    const users = [winner.userId]
    for (let i = 0; i < 9; i++) {
      const other = await createUser('en')
      users.push(other.userId)
    }

    await db
      .prepare(
        `INSERT INTO seasons (id, hijri_year, hijri_month, starts_on, ends_on, status)
         VALUES ('1447-01', 1447, 1, '2025-06-26', '2025-07-25', 'closing')`,
      )
      .run()
    const cohort = await db
      .prepare(`INSERT INTO cohorts (season_id, tier, size) VALUES ('1447-01', 1, 10)`)
      .run()
    const cohortId = Number(cohort.meta.last_row_id)

    for (let idx = 0; idx < users.length; idx++) {
      await db
        .prepare(
          `INSERT INTO season_members (season_id, user_id, tier, cohort_id, xp, reached_at)
           VALUES ('1447-01', ?1, 1, ?2, ?3, '2025-07-01T00:00:00Z')`,
        )
        .bind(users[idx]!, cohortId, 150 - idx * 10)
        .run()
    }

    const processed = await rolloverClosingSeasons(db, 20)
    expect(processed).toBe(1)

    const leagueRes = await exports.default.fetch('http://localhost/api/v1/league', {
      headers: winner.headers,
    })
    const leagueBody = (await leagueRes.json()) as LeagueResponse
    expect(leagueBody.tier).toBe(2)
    expect(leagueBody.pendingReward?.trophies).toBe(30)
    expect(leagueBody.pendingReward?.freezes).toBe(3)

    const claim1 = (await (
      await exports.default.fetch('http://localhost/api/v1/seasons/claim', {
        method: 'POST',
        headers: winner.headers,
      })
    ).json()) as ClaimSeasonsResponse
    expect(claim1).toEqual({ claimedCount: 1, trophiesAdded: 30, freezesAdded: 3 })

    // Second claim is idempotent
    const claim2 = (await (
      await exports.default.fetch('http://localhost/api/v1/seasons/claim', {
        method: 'POST',
        headers: winner.headers,
      })
    ).json()) as ClaimSeasonsResponse
    expect(claim2).toEqual({ claimedCount: 0, trophiesAdded: 0, freezesAdded: 0 })

    const sessionRes = await exports.default.fetch('http://localhost/api/v1/session', {
      method: 'POST',
      headers: winner.headers,
      body: JSON.stringify({ tz: 'UTC' }),
    })
    expect(sessionRes.status).toBe(200)
    const session = (await sessionRes.json()) as SessionResponse
    expect(session.stats.trophies).toBe(30)
    expect(session.stats.freezes).toBe(4) // 1 starting + 3 claimed
  })
})
