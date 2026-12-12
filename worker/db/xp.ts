import { computeCalendarDates, diffLocalDays, hijriPeriodKey } from '@shared/calendar'
import { MAX_REST_DAYS_PER_MONTH } from '@shared/constants'
import { levelFromXp } from '@shared/levels'
import { applyRestDay, applyXpToStreak, settleStreakForDay, type StreakState } from '@shared/streak'
import type {
  CalendarDates,
  DailyGoal,
  DayStatus,
  UserSettings,
  XpBreakdownItem,
  XpResult,
} from '@shared/types'
import { applyLeagueDailyXpCap } from '@shared/xp'
import type { WorkerBindings } from '../env'
import { computeCurrentSeasonSpec, prepareLeagueXpStatements } from '../jobs/leagues'
import {
  mapSettingsRow,
  mapStatsRow,
  type DayLogRow,
  type SettingsRow,
  type StatsRow,
} from './users'

export function parseServerHijriOffset(raw: string | undefined): number {
  const parsed = Number(raw ?? '0')
  return parsed === -1 || parsed === 0 || parsed === 1 ? parsed : 0
}

export function resolveUserDates(
  env: WorkerBindings,
  tz: string,
  settingsRow: SettingsRow,
  now: Date = new Date(),
): { dates: CalendarDates; hijriPeriod: string; settings: UserSettings } {
  const settings = mapSettingsRow(settingsRow)
  const dates = computeCalendarDates({
    tz,
    now,
    serverHijriOffsetDays: parseServerHijriOffset(env.HIJRI_OFFSET_DAYS),
    userHijriAdjust: settings.hijriAdjust,
    ramadanPreviewDay: settings.ramadanPreviewDay,
    demoMode: env.DEMO_MODE === '1',
  })
  const hijriPeriod = hijriPeriodKey(dates.hijri.year, dates.hijri.month)
  return { dates, hijriPeriod, settings }
}

function statsRowToStreakState(row: StatsRow): StreakState {
  return {
    streakCurrent: row.streak_current,
    streakBest: row.streak_best,
    streakLastMet: row.streak_last_met,
    freezes: row.freezes,
    repairOpen: row.repair_open === 1,
    repairDate: row.repair_date,
    repairTarget: row.repair_target,
    restUsed: row.rest_used,
    restPeriod: row.rest_period,
  }
}

export async function settleUserStreak(
  db: D1Database,
  userId: number,
  statsRow: StatsRow,
  dailyGoal: DailyGoal,
  todayLocalDate: string,
  currentHijriPeriod: string,
): Promise<{ statsRow: StatsRow; event: 'freeze_used' | 'repair_opened' | 'streak_lost' | null }> {
  const dayStatusByDate: Record<string, DayStatus> = {}
  if (statsRow.streak_last_met && diffLocalDays(todayLocalDate, statsRow.streak_last_met) > 1) {
    const rows = await db
      .prepare(
        `SELECT local_date, status FROM day_log
         WHERE user_id = ?1 AND local_date > ?2 AND local_date < ?3`,
      )
      .bind(userId, statsRow.streak_last_met, todayLocalDate)
      .all<{ local_date: string; status: DayStatus }>()
    for (const r of rows.results) {
      dayStatusByDate[r.local_date] = r.status
    }
  }

  const result = settleStreakForDay(
    statsRowToStreakState(statsRow),
    todayLocalDate,
    dailyGoal,
    currentHijriPeriod,
    dayStatusByDate,
  )

  if (!result.changed) {
    return { statsRow, event: null }
  }

  const stmts: D1PreparedStatement[] = result.dayUpdates.map((upd) =>
    db
      .prepare(
        `INSERT INTO day_log (user_id, local_date, xp, league_xp, status)
         VALUES (?1, ?2, 0, 0, ?3)
         ON CONFLICT(user_id, local_date) DO UPDATE SET status = excluded.status`,
      )
      .bind(userId, upd.localDate, upd.status),
  )

  stmts.push(
    db
      .prepare(
        `UPDATE user_stats
         SET streak_current = ?1, freezes = ?2, repair_open = ?3, repair_date = ?4,
             repair_target = ?5, rest_used = ?6, rest_period = ?7
         WHERE user_id = ?8`,
      )
      .bind(
        result.next.streakCurrent,
        result.next.freezes,
        result.next.repairOpen ? 1 : 0,
        result.next.repairDate,
        result.next.repairTarget,
        result.next.restUsed,
        result.next.restPeriod,
        userId,
      ),
  )

  await db.batch(stmts)

  const updatedRow: StatsRow = {
    ...statsRow,
    streak_current: result.next.streakCurrent,
    freezes: result.next.freezes,
    repair_open: result.next.repairOpen ? 1 : 0,
    repair_date: result.next.repairDate,
    repair_target: result.next.repairTarget,
    rest_used: result.next.restUsed,
    rest_period: result.next.restPeriod,
  }

  return { statsRow: updatedRow, event: result.event }
}

export async function getDayLog(
  db: D1Database,
  userId: number,
  localDate: string,
): Promise<DayLogRow | null> {
  return db
    .prepare('SELECT * FROM day_log WHERE user_id = ?1 AND local_date = ?2')
    .bind(userId, localDate)
    .first<DayLogRow>()
}

export async function grantXpBatch(
  db: D1Database,
  params: {
    userId: number
    statsRow: StatsRow
    dailyGoal: DailyGoal
    todayLocalDate: string
    dayLog: DayLogRow | null
    earnedXp: number
    learningDone?: boolean
    breakdown: XpBreakdownItem[]
    flagsJson?: string | null
    extraStatements?: D1PreparedStatement[]
    serverHijriOffsetDays?: number
  },
): Promise<XpResult> {
  const {
    userId,
    statsRow,
    dailyGoal,
    todayLocalDate,
    dayLog,
    earnedXp,
    learningDone = false,
    breakdown,
    flagsJson = null,
    extraStatements = [],
    serverHijriOffsetDays = 0,
  } = params

  const currentTodayXp = dayLog?.xp ?? 0
  const currentTodayLeagueXp = dayLog?.league_xp ?? 0
  const currentTodayStatus: DayStatus = dayLog?.status ?? 'open'

  const leagueXp = applyLeagueDailyXpCap(currentTodayLeagueXp, earnedXp)
  const newTodayXp = currentTodayXp + earnedXp
  const newTodayLeagueXp = currentTodayLeagueXp + leagueXp

  const newXpTotal = statsRow.xp_total + earnedXp
  const newLevelInfo = levelFromXp(newXpTotal)
  const levelUp = newLevelInfo.level > statsRow.level

  const streakOutcome = applyXpToStreak(
    statsRowToStreakState(statsRow),
    todayLocalDate,
    newTodayXp,
    dailyGoal,
    currentTodayStatus,
    learningDone,
  )

  const stmts: D1PreparedStatement[] = [...extraStatements]
  const nowIso = new Date().toISOString()

  if (leagueXp > 0) {
    const seasonSpec = computeCurrentSeasonSpec(new Date(), serverHijriOffsetDays)
    const leagueStmts = await prepareLeagueXpStatements(db, {
      userId,
      leagueTier: statsRow.league_tier,
      leagueXp,
      seasonSpec,
      nowIso,
    })
    stmts.push(...leagueStmts)
  }

  stmts.push(
    db
      .prepare(
        `INSERT INTO day_log (user_id, local_date, xp, league_xp, status, flags)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6)
         ON CONFLICT(user_id, local_date) DO UPDATE SET
           xp = day_log.xp + ?7,
           league_xp = day_log.league_xp + ?8,
           status = ?5,
           flags = COALESCE(?6, day_log.flags)`,
      )
      .bind(
        userId,
        todayLocalDate,
        newTodayXp,
        newTodayLeagueXp,
        streakOutcome.todayStatus,
        flagsJson,
        earnedXp,
        leagueXp,
      ),
  )

  stmts.push(
    db
      .prepare(
        `UPDATE user_stats
         SET xp_total = xp_total + ?1,
             level = MAX(level, ?2),
             streak_current = ?3,
             streak_best = ?4,
             streak_last_met = ?5,
             freezes = ?6,
             repair_open = ?7,
             repair_date = ?8,
             repair_target = ?9
         WHERE user_id = ?10`,
      )
      .bind(
        earnedXp,
        newLevelInfo.level,
        streakOutcome.next.streakCurrent,
        streakOutcome.next.streakBest,
        streakOutcome.next.streakLastMet,
        streakOutcome.next.freezes,
        streakOutcome.next.repairOpen ? 1 : 0,
        streakOutcome.next.repairDate,
        streakOutcome.next.repairTarget,
        userId,
      ),
  )

  await db.batch(stmts)

  let streakEvent: XpResult['streak']['event'] = null
  if (streakOutcome.milestoneReached) {
    streakEvent = 'milestone'
  } else if (streakOutcome.repaired) {
    streakEvent = 'repaired'
  } else if (streakOutcome.todayStatus === 'met' && currentTodayStatus !== 'met') {
    streakEvent = 'streak_met'
  }

  return {
    xp: earnedXp,
    leagueXp,
    breakdown,
    xpTotal: newXpTotal,
    level: newLevelInfo.level,
    levelUp,
    today: {
      xp: newTodayXp,
      goal: dailyGoal,
      status: streakOutcome.todayStatus,
    },
    streak: {
      current: streakOutcome.next.streakCurrent,
      best: streakOutcome.next.streakBest,
      event: streakEvent,
      milestone: streakOutcome.milestoneReached,
      freezeEarned: streakOutcome.freezeEarned,
    },
    badges: [],
  }
}

export async function performRestDay(
  db: D1Database,
  userId: number,
  statsRow: StatsRow,
  todayLocalDate: string,
  currentHijriPeriod: string,
  dayLog: DayLogRow | null,
) {
  const currentStatus: DayStatus = dayLog?.status ?? 'open'
  const outcome = applyRestDay(
    statsRowToStreakState(statsRow),
    todayLocalDate,
    currentHijriPeriod,
    currentStatus,
  )

  if (!outcome.ok) {
    return outcome
  }

  await db.batch([
    db
      .prepare(
        `INSERT INTO day_log (user_id, local_date, xp, league_xp, status)
         VALUES (?1, ?2, 0, 0, 'rest')
         ON CONFLICT(user_id, local_date) DO UPDATE SET status = 'rest'`,
      )
      .bind(userId, todayLocalDate),
    db
      .prepare(
        `UPDATE user_stats
         SET rest_used = ?1, rest_period = ?2, repair_open = ?3,
             repair_date = ?4, repair_target = ?5
         WHERE user_id = ?6`,
      )
      .bind(
        outcome.next.restUsed,
        outcome.next.restPeriod,
        outcome.next.repairOpen ? 1 : 0,
        outcome.next.repairDate,
        outcome.next.repairTarget,
        userId,
      ),
  ])

  const nextStatsRow: StatsRow = {
    ...statsRow,
    rest_used: outcome.next.restUsed,
    rest_period: outcome.next.restPeriod,
    repair_open: outcome.next.repairOpen ? 1 : 0,
    repair_date: outcome.next.repairDate,
    repair_target: outcome.next.repairTarget,
  }

  return {
    ok: true as const,
    status: 'rest' as const,
    restUsed: outcome.next.restUsed,
    restRemaining: Math.max(0, MAX_REST_DAYS_PER_MONTH - outcome.next.restUsed),
    streak: mapStatsRow(nextStatsRow),
  }
}
