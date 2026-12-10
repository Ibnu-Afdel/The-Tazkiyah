import { generateAlias } from '@shared/alias'
import type {
  Appearance,
  AsrMethod,
  DailyGoal,
  DayStatus,
  Lang,
  NameMode,
  PrayerMethod,
  SeekerKind,
  UserProfile,
  UserSettings,
  UserStats,
} from '@shared/types'

export interface UserRow {
  id: number
  created_at: string
  lang: Lang
  tz: string
  name_mode: NameMode
  nickname: string | null
  alias: string
  seeker_kind: SeekerKind | null
  onboarded: number
  last_seen_at: string | null
}

export interface SettingsRow {
  user_id: number
  daily_goal: number
  appearance: Appearance
  hijri_adjust: number
  prayer_lat: number | null
  prayer_lon: number | null
  prayer_city: string | null
  prayer_method: PrayerMethod
  asr_method: AsrMethod
  show_ethiopian: number
  reminder_hour: number | null
  streak_nudge: number
  ramadan_preview_day: number | null
}

export interface StatsRow {
  user_id: number
  xp_total: number
  level: number
  trophies: number
  league_tier: number
  streak_current: number
  streak_best: number
  streak_last_met: string | null
  freezes: number
  repair_open: number
  repair_date: string | null
  repair_target: number | null
  rest_used: number
  rest_period: string | null
}

export interface DayLogRow {
  user_id: number
  local_date: string
  xp: number
  league_xp: number
  status: DayStatus
  checkin: string | null
  flags: string | null
}

export function normalizeTimeZone(tz: string | undefined): string {
  if (!tz || tz.length > 64) {
    return 'UTC'
  }
  try {
    Intl.DateTimeFormat('en-US', { timeZone: tz }).format(new Date())
    return tz
  } catch {
    return 'UTC'
  }
}

export function resolveDisplayName(
  row: Pick<UserRow, 'id' | 'lang' | 'name_mode' | 'nickname' | 'alias'>,
  quranDisplayName?: string | null,
): string {
  if (row.name_mode === 'nickname' && row.nickname) {
    return row.nickname
  }
  if (row.name_mode === 'quran' && quranDisplayName) {
    return quranDisplayName
  }
  return generateAlias(row.id, row.lang)
}

export function resolveBoardName(
  row: Pick<UserRow, 'id' | 'name_mode' | 'nickname' | 'alias'>,
  viewerLang: Lang,
  quranDisplayName?: string | null,
): string {
  if (row.name_mode === 'nickname' && row.nickname) {
    return row.nickname
  }
  if (row.name_mode === 'quran' && quranDisplayName) {
    return quranDisplayName
  }
  return generateAlias(row.id, viewerLang)
}

export function mapUserRow(row: UserRow, quranDisplayName?: string | null): UserProfile {
  const alias = generateAlias(row.id, row.lang)
  return {
    id: row.id,
    lang: row.lang,
    tz: row.tz,
    nameMode: row.name_mode,
    nickname: row.nickname,
    alias,
    displayName: resolveDisplayName({ ...row, alias }, quranDisplayName),
    quranName: quranDisplayName ?? null,
    seekerKind: row.seeker_kind,
    onboarded: row.onboarded === 1,
  }
}

export function mapSettingsRow(row: SettingsRow): UserSettings {
  const goal = row.daily_goal === 20 || row.daily_goal === 50 ? row.daily_goal : 30
  const adjust = row.hijri_adjust === -1 || row.hijri_adjust === 1 ? row.hijri_adjust : 0
  return {
    dailyGoal: goal as DailyGoal,
    appearance: row.appearance,
    hijriAdjust: adjust,
    prayerLat: row.prayer_lat,
    prayerLon: row.prayer_lon,
    prayerCity: row.prayer_city,
    prayerMethod: row.prayer_method,
    asrMethod: row.asr_method,
    showEthiopian: row.show_ethiopian === 1,
    reminderHour: row.reminder_hour,
    streakNudge: row.streak_nudge === 1,
    ramadanPreviewDay: row.ramadan_preview_day,
  }
}

export function mapStatsRow(row: StatsRow): UserStats {
  return {
    xpTotal: row.xp_total,
    level: row.level,
    trophies: row.trophies,
    leagueTier: row.league_tier,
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

export async function getUserBundle(
  db: D1Database,
  userId: number,
): Promise<{
  user: UserRow
  settings: SettingsRow
  stats: StatsRow
  quranName: string | null
} | null> {
  const [user, settings, stats, quranIdentity] = await Promise.all([
    db.prepare('SELECT * FROM users WHERE id = ?1').bind(userId).first<UserRow>(),
    db.prepare('SELECT * FROM settings WHERE user_id = ?1').bind(userId).first<SettingsRow>(),
    db.prepare('SELECT * FROM user_stats WHERE user_id = ?1').bind(userId).first<StatsRow>(),
    db
      .prepare(
        "SELECT display_name FROM identities WHERE user_id = ?1 AND provider = 'quran' LIMIT 1",
      )
      .bind(userId)
      .first<{ display_name: string | null }>(),
  ])
  if (!user || !settings || !stats) {
    return null
  }
  return { user, settings, stats, quranName: quranIdentity?.display_name ?? null }
}
