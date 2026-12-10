import {
  addDaysToGregorian,
  computeCalendarDates,
  formatLocalDate,
  hijriPeriodKey,
} from '@shared/calendar'
import { computeCohortRollover, LEAGUE_COHORT_MAX } from '@shared/league'
import type { Lang, LeaderboardTotalEntry, NameMode } from '@shared/types'
import { resolveBoardName, resolveDisplayName } from '../db/users'

export interface SeasonRow {
  id: string
  hijri_year: number
  hijri_month: number
  starts_on: string
  ends_on: string | null
  status: 'active' | 'closing' | 'closed'
}

export interface SeasonSpec {
  id: string
  hijriYear: number
  hijriMonth: number
  startsOn: string
  endsOn: string
}

export function computeCurrentSeasonSpec(
  now: Date = new Date(),
  serverHijriOffsetDays = 0,
): SeasonSpec {
  const current = computeCalendarDates({
    tz: 'UTC',
    now,
    serverHijriOffsetDays,
    userHijriAdjust: 0,
  })
  const targetYear = current.hijri.year
  const targetMonth = current.hijri.month
  const id = hijriPeriodKey(targetYear, targetMonth)

  let startsOn = current.localDate
  for (let back = 1; back <= 31; back++) {
    const d = new Date(now.getTime() - back * 86_400_000)
    const c = computeCalendarDates({ tz: 'UTC', now: d, serverHijriOffsetDays, userHijriAdjust: 0 })
    if (c.hijri.year === targetYear && c.hijri.month === targetMonth) {
      startsOn = c.localDate
    } else {
      break
    }
  }

  let endsOn = current.localDate
  for (let fwd = 1; fwd <= 31; fwd++) {
    const d = new Date(now.getTime() + fwd * 86_400_000)
    const c = computeCalendarDates({ tz: 'UTC', now: d, serverHijriOffsetDays, userHijriAdjust: 0 })
    if (c.hijri.year === targetYear && c.hijri.month === targetMonth) {
      endsOn = c.localDate
    } else {
      break
    }
  }

  return { id, hijriYear: targetYear, hijriMonth: targetMonth, startsOn, endsOn }
}

export async function ensureActiveSeason(db: D1Database, spec: SeasonSpec): Promise<SeasonRow> {
  const existing = await db
    .prepare('SELECT * FROM seasons WHERE id = ?1')
    .bind(spec.id)
    .first<SeasonRow>()
  if (existing) {
    return existing
  }

  await db.batch([
    db
      .prepare(`UPDATE seasons SET status = 'closing' WHERE status = 'active' AND id != ?1`)
      .bind(spec.id),
    db
      .prepare(
        `INSERT OR IGNORE INTO seasons (id, hijri_year, hijri_month, starts_on, ends_on, status)
         VALUES (?1, ?2, ?3, ?4, ?5, 'active')`,
      )
      .bind(spec.id, spec.hijriYear, spec.hijriMonth, spec.startsOn, spec.endsOn),
  ])

  const row = await db
    .prepare('SELECT * FROM seasons WHERE id = ?1')
    .bind(spec.id)
    .first<SeasonRow>()
  if (row) return row

  return {
    id: spec.id,
    hijri_year: spec.hijriYear,
    hijri_month: spec.hijriMonth,
    starts_on: spec.startsOn,
    ends_on: spec.endsOn,
    status: 'active',
  }
}

export async function prepareLeagueXpStatements(
  db: D1Database,
  params: {
    userId: number
    leagueTier: number
    leagueXp: number
    seasonSpec: SeasonSpec
    nowIso: string
  },
): Promise<D1PreparedStatement[]> {
  const { userId, leagueTier, leagueXp, seasonSpec, nowIso } = params
  if (leagueXp <= 0) {
    return []
  }

  await ensureActiveSeason(db, seasonSpec)

  const existingMember = await db
    .prepare('SELECT cohort_id FROM season_members WHERE season_id = ?1 AND user_id = ?2')
    .bind(seasonSpec.id, userId)
    .first<{ cohort_id: number }>()

  if (existingMember) {
    return [
      db
        .prepare(
          `UPDATE season_members
           SET xp = xp + ?1, reached_at = ?2
           WHERE season_id = ?3 AND user_id = ?4`,
        )
        .bind(leagueXp, nowIso, seasonSpec.id, userId),
    ]
  }

  const tier = Math.max(1, Math.min(7, Math.floor(leagueTier || 1)))
  let reservedCohortId: number | null = null

  for (let attempt = 0; attempt < 2; attempt++) {
    const open = await db
      .prepare(
        `SELECT id FROM cohorts
         WHERE season_id = ?1 AND tier = ?2 AND size < ?3
         ORDER BY size DESC, id ASC
         LIMIT 1`,
      )
      .bind(seasonSpec.id, tier, LEAGUE_COHORT_MAX)
      .first<{ id: number }>()

    let candidateId = open?.id
    if (!candidateId) {
      const inserted = await db
        .prepare('INSERT INTO cohorts (season_id, tier, size) VALUES (?1, ?2, 0)')
        .bind(seasonSpec.id, tier)
        .run()
      candidateId = Number(inserted.meta.last_row_id)
    }

    const res = await db
      .prepare('UPDATE cohorts SET size = size + 1 WHERE id = ?1 AND size < ?2')
      .bind(candidateId, LEAGUE_COHORT_MAX)
      .run()
    if ((res.meta.changes ?? 0) === 1) {
      reservedCohortId = candidateId
      break
    }
  }

  if (!reservedCohortId) {
    return []
  }

  return [
    db
      .prepare(
        `INSERT INTO season_members (season_id, user_id, tier, cohort_id, xp, reached_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6)
         ON CONFLICT(season_id, user_id) DO UPDATE SET
           xp = season_members.xp + excluded.xp,
           reached_at = excluded.reached_at`,
      )
      .bind(seasonSpec.id, userId, tier, reservedCohortId, leagueXp, nowIso),
  ]
}

interface RolloverCursor {
  seasonId: string
  lastCohortId: number
}

export async function rolloverClosingSeasons(db: D1Database, batchLimit = 20): Promise<number> {
  const closingSeason = await db
    .prepare(`SELECT id FROM seasons WHERE status = 'closing' ORDER BY id ASC LIMIT 1`)
    .first<{ id: string }>()

  if (!closingSeason) {
    return 0
  }

  const jobRow = await db
    .prepare(`SELECT cursor FROM jobs WHERE name = 'league_rollover'`)
    .first<{ cursor: string | null }>()

  let lastCohortId = 0
  if (jobRow?.cursor) {
    try {
      const parsed = JSON.parse(jobRow.cursor) as RolloverCursor
      if (parsed.seasonId === closingSeason.id) {
        lastCohortId = parsed.lastCohortId
      }
    } catch {
      lastCohortId = 0
    }
  }

  const cohortsRes = await db
    .prepare(
      `SELECT id, tier FROM cohorts
       WHERE season_id = ?1 AND id > ?2
       ORDER BY id ASC
       LIMIT ?3`,
    )
    .bind(closingSeason.id, lastCohortId, batchLimit)
    .all<{ id: number; tier: number }>()

  const cohorts = cohortsRes.results
  const stmts: D1PreparedStatement[] = []
  let maxProcessedId = lastCohortId

  for (const cohort of cohorts) {
    maxProcessedId = cohort.id
    const membersRes = await db
      .prepare(
        `SELECT user_id, tier, xp, reached_at
         FROM season_members
         WHERE cohort_id = ?1`,
      )
      .bind(cohort.id)
      .all<{ user_id: number; tier: number; xp: number; reached_at: string }>()

    const outcomes = computeCohortRollover(
      cohort.tier,
      membersRes.results.map((m) => ({
        userId: m.user_id,
        tier: m.tier,
        xp: m.xp,
        reachedAt: m.reached_at,
      })),
    )

    for (const out of outcomes) {
      stmts.push(
        db
          .prepare(
            `UPDATE season_members
             SET rank = ?1, result = ?2
             WHERE season_id = ?3 AND user_id = ?4`,
          )
          .bind(out.rank, out.result, closingSeason.id, out.userId),
      )
      if (out.nextTier !== cohort.tier) {
        stmts.push(
          db
            .prepare('UPDATE user_stats SET league_tier = ?1 WHERE user_id = ?2')
            .bind(out.nextTier, out.userId),
        )
      }
      if (out.trophies > 0 || out.freezes > 0) {
        stmts.push(
          db
            .prepare(
              `INSERT INTO rewards (user_id, season_id, freezes, trophies, claimed)
               VALUES (?1, ?2, ?3, ?4, 0)
               ON CONFLICT(user_id, season_id) DO NOTHING`,
            )
            .bind(out.userId, closingSeason.id, out.freezes, out.trophies),
        )
      }
    }
  }

  const nowIso = new Date().toISOString()
  if (cohorts.length < batchLimit) {
    stmts.push(
      db.prepare(`UPDATE seasons SET status = 'closed' WHERE id = ?1`).bind(closingSeason.id),
      db
        .prepare(
          `INSERT INTO jobs (name, cursor, updated_at)
           VALUES ('league_rollover', NULL, ?1)
           ON CONFLICT(name) DO UPDATE SET cursor = NULL, updated_at = excluded.updated_at`,
        )
        .bind(nowIso),
    )
  } else {
    const nextCursor = JSON.stringify({ seasonId: closingSeason.id, lastCohortId: maxProcessedId })
    stmts.push(
      db
        .prepare(
          `INSERT INTO jobs (name, cursor, updated_at)
           VALUES ('league_rollover', ?1, ?2)
           ON CONFLICT(name) DO UPDATE SET cursor = excluded.cursor, updated_at = excluded.updated_at`,
        )
        .bind(nextCursor, nowIso),
    )
  }

  if (stmts.length > 0) {
    await db.batch(stmts)
  }
  return cohorts.length
}

export interface StoredAllTimeRow {
  rank: number
  userId: number
  lang: Lang
  nameMode: NameMode
  nickname: string | null
  alias: string
  quranName: string | null
  xpTotal: number
  level: number
  trophies: number
}

export interface StoredAllTimeSnapshot {
  updatedAt: string
  rows: StoredAllTimeRow[]
}

export const ALL_TIME_KV_KEY = 'leaderboard:total'

export async function refreshAllTimeLeaderboard(
  db: D1Database,
  kv: KVNamespace,
): Promise<StoredAllTimeSnapshot> {
  const res = await db
    .prepare(
      `SELECT u.id, u.lang, u.name_mode, u.nickname, u.alias,
              s.xp_total, s.level, s.trophies,
              q.display_name AS quran_name
       FROM user_stats s
       JOIN users u ON u.id = s.user_id
       LEFT JOIN identities q ON q.user_id = u.id AND q.provider = 'quran'
       WHERE u.onboarded = 1
       ORDER BY s.xp_total DESC, u.id ASC
       LIMIT 50`,
    )
    .all<{
      id: number
      lang: Lang
      name_mode: NameMode
      nickname: string | null
      alias: string
      xp_total: number
      level: number
      trophies: number
      quran_name: string | null
    }>()

  const snapshot: StoredAllTimeSnapshot = {
    updatedAt: new Date().toISOString(),
    rows: res.results.map((r, i) => ({
      rank: i + 1,
      userId: r.id,
      lang: r.lang,
      nameMode: r.name_mode,
      nickname: r.nickname,
      alias: r.alias,
      quranName: r.quran_name,
      xpTotal: r.xp_total,
      level: r.level,
      trophies: r.trophies,
    })),
  }

  await kv.put(ALL_TIME_KV_KEY, JSON.stringify(snapshot), { expirationTtl: 3600 })
  return snapshot
}

export function formatAllTimeEntries(
  rows: StoredAllTimeRow[],
  viewerLang: Lang,
): LeaderboardTotalEntry[] {
  return rows.map((r) => ({
    rank: r.rank,
    userId: r.userId,
    name: resolveBoardName(
      { id: r.userId, name_mode: r.nameMode, nickname: r.nickname, alias: r.alias },
      viewerLang,
      r.quranName,
    ),
    xpTotal: r.xpTotal,
    level: r.level,
    trophies: r.trophies,
  }))
}

export { addDaysToGregorian, formatLocalDate, resolveDisplayName }
