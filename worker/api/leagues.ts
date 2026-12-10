import { Hono } from 'hono'
import { diffLocalDays } from '@shared/calendar'
import { computeCohortZones, getTierSpec } from '@shared/league'
import type {
  ClaimSeasonsResponse,
  Lang,
  LeaderboardTotalResponse,
  LeagueResponse,
  LeagueResult,
  LeagueZone,
  NameMode,
} from '@shared/types'
import { requireAuth } from '../auth/middleware'
import { getUserBundle, resolveBoardName } from '../db/users'
import { parseServerHijriOffset } from '../db/xp'
import type { WorkerEnv } from '../env'
import {
  ALL_TIME_KV_KEY,
  computeCurrentSeasonSpec,
  ensureActiveSeason,
  formatAllTimeEntries,
  refreshAllTimeLeaderboard,
  type StoredAllTimeSnapshot,
} from '../jobs/leagues'
import { AppError } from '../lib/errors'
import { rateLimitMiddleware } from '../lib/rateLimit'

export const leagueRoutes = new Hono<WorkerEnv>()

const authGuard = requireAuth()
const defaultRateLimit = rateLimitMiddleware({
  bucket: 'api_default',
  limit: 60,
  windowSeconds: 60,
})

leagueRoutes.use('/league', authGuard, defaultRateLimit)
leagueRoutes.use('/leaderboard/*', authGuard, defaultRateLimit)
leagueRoutes.use('/seasons/*', authGuard, defaultRateLimit)

leagueRoutes.get('/league', async (c) => {
  const userId = c.get('user')!.id
  const bundle = await getUserBundle(c.env.DB, userId)
  if (!bundle) {
    throw new AppError(404, 'user_not_found', 'Account not found.')
  }

  const offset = parseServerHijriOffset(c.env.HIJRI_OFFSET_DAYS)
  const spec = computeCurrentSeasonSpec(new Date(), offset)
  const season = await ensureActiveSeason(c.env.DB, spec)

  const myMember = await c.env.DB.prepare(
    'SELECT tier, cohort_id, xp FROM season_members WHERE season_id = ?1 AND user_id = ?2',
  )
    .bind(season.id, userId)
    .first<{ tier: number; cohort_id: number; xp: number }>()

  const activeTier = myMember?.tier ?? bundle.stats.league_tier
  const tierSpec = getTierSpec(activeTier)

  let rows: LeagueResponse['rows'] = []
  let myRank: number | null = null
  let cohortSize = 0

  if (myMember) {
    const membersRes = await c.env.DB.prepare(
      `SELECT m.user_id, m.xp, m.reached_at,
              u.name_mode, u.nickname, u.alias,
              q.display_name AS quran_name
       FROM season_members m
       JOIN users u ON u.id = m.user_id
       LEFT JOIN identities q ON q.user_id = u.id AND q.provider = 'quran'
       WHERE m.cohort_id = ?1
       ORDER BY m.xp DESC, m.reached_at ASC, m.user_id ASC`,
    )
      .bind(myMember.cohort_id)
      .all<{
        user_id: number
        xp: number
        reached_at: string
        name_mode: NameMode
        nickname: string | null
        alias: string
        quran_name: string | null
      }>()

    cohortSize = membersRes.results.length
    const { promoteCount, demoteCount } = computeCohortZones(activeTier, cohortSize)
    const demoteStart = cohortSize - demoteCount + 1

    rows = membersRes.results.map((r, idx) => {
      const rank = idx + 1
      let zone: LeagueZone = 'stay'
      if (promoteCount > 0 && rank <= promoteCount && activeTier < 7) {
        zone = 'promote'
      } else if (demoteCount > 0 && rank >= demoteStart && rank > promoteCount && activeTier > 1) {
        zone = 'demote'
      }
      if (r.user_id === userId) {
        myRank = rank
      }
      return {
        rank,
        userId: r.user_id,
        name: resolveBoardName(
          { id: r.user_id, name_mode: r.name_mode, nickname: r.nickname, alias: r.alias },
          bundle.user.lang as Lang,
          r.quran_name,
        ),
        xp: r.xp,
        isMe: r.user_id === userId,
        zone,
      }
    })
  }

  const pendingRow = await c.env.DB.prepare(
    `SELECT r.season_id, r.freezes, r.trophies, m.rank, m.result, m.tier
     FROM rewards r
     LEFT JOIN season_members m ON m.season_id = r.season_id AND m.user_id = r.user_id
     WHERE r.user_id = ?1 AND r.claimed = 0
     ORDER BY r.season_id DESC
     LIMIT 1`,
  )
    .bind(userId)
    .first<{
      season_id: string
      freezes: number
      trophies: number
      rank: number | null
      result: LeagueResult | null
      tier: number | null
    }>()

  const todayUtc = new Date().toISOString().slice(0, 10)
  const daysLeft =
    season.ends_on !== null ? Math.max(0, diffLocalDays(season.ends_on, todayUtc) + 1) : null

  const payload: LeagueResponse = {
    season: {
      id: season.id,
      hijriYear: season.hijri_year,
      hijriMonth: season.hijri_month,
      startsOn: season.starts_on,
      endsOn: season.ends_on,
      daysLeft,
    },
    tier: activeTier,
    tierKey: tierSpec.key,
    cohortSize,
    myRank,
    myXp: myMember?.xp ?? 0,
    rows,
    pendingReward: pendingRow
      ? {
          seasonId: pendingRow.season_id,
          freezes: pendingRow.freezes,
          trophies: pendingRow.trophies,
          rank: pendingRow.rank,
          result: pendingRow.result,
          tier: pendingRow.tier,
        }
      : null,
  }

  return c.json(payload)
})

leagueRoutes.get('/leaderboard/total', async (c) => {
  const userId = c.get('user')!.id
  const bundle = await getUserBundle(c.env.DB, userId)
  if (!bundle) {
    throw new AppError(404, 'user_not_found', 'Account not found.')
  }

  let snapshot = await c.env.KV.get<StoredAllTimeSnapshot>(ALL_TIME_KV_KEY, 'json')
  if (!snapshot) {
    snapshot = await refreshAllTimeLeaderboard(c.env.DB, c.env.KV)
  }

  const entries = formatAllTimeEntries(snapshot.rows, bundle.user.lang as Lang)
  const mine = entries.find((e) => e.userId === userId)

  const payload: LeaderboardTotalResponse = {
    updatedAt: snapshot.updatedAt,
    entries,
    myRank: mine ? mine.rank : '50+',
    myXpTotal: bundle.stats.xp_total,
  }

  return c.json(payload)
})

leagueRoutes.post('/seasons/claim', async (c) => {
  const userId = c.get('user')!.id

  const claimed = await c.env.DB.prepare(
    `UPDATE rewards
     SET claimed = 1
     WHERE user_id = ?1 AND claimed = 0
     RETURNING freezes, trophies`,
  )
    .bind(userId)
    .all<{ freezes: number; trophies: number }>()

  const rows = claimed.results
  if (rows.length === 0) {
    const empty: ClaimSeasonsResponse = {
      claimedCount: 0,
      trophiesAdded: 0,
      freezesAdded: 0,
    }
    return c.json(empty)
  }

  const trophiesAdded = rows.reduce((sum, r) => sum + r.trophies, 0)
  const freezesAdded = rows.reduce((sum, r) => sum + r.freezes, 0)

  await c.env.DB.prepare(
    `UPDATE user_stats
     SET trophies = trophies + ?1,
         freezes = freezes + ?2
     WHERE user_id = ?3`,
  )
    .bind(trophiesAdded, freezesAdded, userId)
    .run()

  const payload: ClaimSeasonsResponse = {
    claimedCount: rows.length,
    trophiesAdded,
    freezesAdded,
  }
  return c.json(payload)
})
