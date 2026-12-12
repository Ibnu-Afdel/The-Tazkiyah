import type { EncouragementPhrase } from './circles'
import type { JourneyId } from './journeys'

export type Lang = 'en' | 'am' | 'ar'
export type Appearance = 'light' | 'dark' | 'auto'
export type DailyGoal = 20 | 30 | 50
export type PrayerMethod = 'MWL' | 'UQ' | 'EGY' | 'KHI' | 'ISNA'
export type AsrMethod = 'standard' | 'hanafi'
export type NameMode = 'alias' | 'nickname' | 'quran'
export type SeekerKind = 'brother' | 'sister'
export type DayStatus = 'open' | 'met' | 'rest' | 'frozen' | 'missed'

export interface ApiErrorBody {
  error: {
    code: string
    message: string
  }
}

export interface HealthResponse {
  ok: boolean
  version: string
  time: string
}

export interface UserProfile {
  id: number
  lang: Lang
  tz: string
  nameMode: NameMode
  nickname: string | null
  alias: string
  displayName: string
  quranName?: string | null
  seekerKind: SeekerKind | null
  onboarded: boolean
}

export interface UserSettings {
  dailyGoal: DailyGoal
  appearance: Appearance
  hijriAdjust: -1 | 0 | 1
  prayerLat: number | null
  prayerLon: number | null
  prayerCity: string | null
  prayerMethod: PrayerMethod
  asrMethod: AsrMethod
  showEthiopian: boolean
  reminderHour: number | null
  streakNudge: boolean
  ramadanPreviewDay: number | null
}

export interface UserStats {
  xpTotal: number
  level: number
  trophies: number
  leagueTier: number
  streakCurrent: number
  streakBest: number
  streakLastMet: string | null
  freezes: number
  repairOpen: boolean
  repairDate: string | null
  repairTarget: number | null
  restUsed: number
  restPeriod: string | null
}

export interface CalendarDates {
  localDate: string
  gregorian: {
    year: number
    month: number
    day: number
  }
  hijri: {
    year: number
    month: number
    day: number
    monthKey: string
    isPreview: boolean
  }
  ethiopian: {
    year: number
    month: number
    day: number
    monthKey: string
  }
}

export interface FeatureFlags {
  learnMore: boolean
  quranId: boolean
  push: boolean
  demo: boolean
}

export interface GuestAuthResponse {
  token: string
  user: UserProfile
}

export interface SessionResponse {
  user: UserProfile
  settings: UserSettings
  stats: UserStats
  today: {
    localDate: string
    xp: number
    goal: DailyGoal
    status: DayStatus
    /** All five prayers recorded today (the check-in XP has been earned). */
    checkinDone: boolean
    checkinHabits: string[]
  }
  dates: CalendarDates
  contentVersion: string
  flags: FeatureFlags
  vapidPublicKey?: string | null
  unseenIftarUpdates: number
  streakEvent?: 'freeze_used' | 'repair_opened' | 'streak_lost' | null
}

export interface CheckinResponse {
  habits: string[]
  complete: boolean
  /** Set only on the save that recorded the fifth prayer. */
  result: XpResult | null
}

export interface XpBreakdownItem {
  reason: string
  xp: number
}

export interface XpResult {
  xp: number
  leagueXp: number
  breakdown: XpBreakdownItem[]
  xpTotal: number
  level: number
  levelUp: boolean
  today: {
    xp: number
    goal: DailyGoal
    status: DayStatus
  }
  streak: {
    current: number
    best: number
    event?: 'streak_met' | 'repaired' | 'milestone' | null
    milestone?: number | null
    freezeEarned?: boolean
  }
  badges: string[]
}

export interface RestDayResponse {
  status: 'rest'
  restUsed: number
  restRemaining: number
  streak: UserStats
}

export interface LearnProgressResponse {
  doneLessons: Array<{
    lessonId: string
    completedAt: string
    xp: number
    perfect: boolean
  }>
  passedChapters: Array<{
    chapterId: string
    reviewPassedAt: string
  }>
  quickReviewDoneToday: boolean
}

export interface GradeAnswerResponse {
  correct: boolean
  correctId?: string
}

export interface QuickReviewStartResponse {
  questionIds: string[]
  chapterByQuestion: Record<string, string>
}

export interface ChapterReviewCompleteResponse {
  passed: boolean
  correct: number
  total: number
  required: number
  xp: number
  xpResult: XpResult | null
}

export type FastingStatus = 'fasted' | 'excused' | 'missed'

export interface RamadanDayEntry {
  day: number
  status: FastingStatus | null
  qiyam: boolean
}

export interface KhatmSummary {
  targetDay: number
  pagesRead: number
  pagesPerDay: number
  pagesToday: number
  behindBy: number
}

export interface QadaSummary {
  owed: number
  done: number
}

export interface RamadanHubResponse {
  hijriYear: number
  day: number
  maxLogDay: number
  isRamadan: boolean
  days: RamadanDayEntry[]
  khatm: KhatmSummary
  qada: QadaSummary
}

export type IftarPlaceKind = 'home' | 'mosque' | 'restaurant' | 'other'
export type IftarAudience = 'brothers' | 'sisters' | 'families' | 'anyone'
export type IftarStatus = 'open' | 'cancelled' | 'hidden'
export type IftarRequestStatus =
  'pending' | 'accepted' | 'declined' | 'withdrawn' | 'removed' | 'cancelled'
export type IftarReportReason = 'unsafe' | 'fake' | 'inappropriate' | 'other'

export interface IftarPublicSummary {
  id: string
  demo: boolean
  hostId: number
  hostName: string
  date: string
  hijriDay: number
  meetTime: string
  iftarTime: string
  tz: string
  areaLat: number
  areaLon: number
  areaName: string
  placeKind: IftarPlaceKind
  audience: IftarAudience
  seats: number
  seatsTaken: number
  seatsLeft: number
  notes: string[]
  status: IftarStatus
  distanceKm?: number
  joinAllowed?: boolean
  joinDisabledReason?: string | null
  myRequest?: {
    id: string
    people: number
    note: string | null
    status: IftarRequestStatus
    demoAutoAcceptMs?: number
  } | null
}

export interface IftarHostRequestItem {
  id: string
  guestId: number
  guestName: string
  people: number
  note: string | null
  status: IftarRequestStatus
  attendedCount: number
  seenByHost: boolean
  createdAt: string
}

export interface IftarDetailResponse extends IftarPublicSummary {
  isHost: boolean
  // Only present for host and accepted guests
  lat?: number
  lon?: number
  addressDetails?: string | null
  requests?: IftarHostRequestItem[]
}

export interface IftarUpdatesResponse {
  unseenCount: number
  items: Array<{
    iftarId: string
    areaName: string
    kind: 'new_request' | 'request_accepted' | 'request_declined' | 'iftar_cancelled'
  }>
}

export type HifzGrade = 'again' | 'hard' | 'good' | 'easy'

export interface HifzPlanItem {
  surah: number
  intervalDays: number
  ease: number
  dueDate: string
  reviews: number
  lapses: number
  due: boolean
}

export interface HifzPlanResponse {
  today: string
  items: HifzPlanItem[]
  dueCount: number
}

export type LeagueTierKey = 'seed' | 'sprout' | 'sapling' | 'olive' | 'palm' | 'cedar' | 'orchard'
export type LeagueResult = 'promoted' | 'demoted' | 'stayed'
export type LeagueZone = 'promote' | 'stay' | 'demote'

export interface LeagueRow {
  rank: number
  userId: number
  name: string
  xp: number
  isMe: boolean
  zone: LeagueZone
}

export interface LeaguePendingReward {
  seasonId: string
  freezes: number
  trophies: number
  result: LeagueResult | null
  rank: number | null
  tier: number | null
}

export interface LeagueResponse {
  season: {
    id: string
    hijriYear: number
    hijriMonth: number
    startsOn: string
    endsOn: string | null
    daysLeft: number | null
  }
  tier: number
  tierKey: LeagueTierKey
  cohortSize: number
  myRank: number | null
  myXp: number
  rows: LeagueRow[]
  pendingReward: LeaguePendingReward | null
}

export interface LeaderboardTotalEntry {
  rank: number
  userId: number
  name: string
  xpTotal: number
  level: number
  trophies: number
}

export interface LeaderboardTotalResponse {
  updatedAt: string
  entries: LeaderboardTotalEntry[]
  myRank: number | '50+'
  myXpTotal: number
}

export interface ClaimSeasonsResponse {
  claimedCount: number
  trophiesAdded: number
  freezesAdded: number
}

export type CirclePurpose = 'friends' | 'family' | 'class'

export interface CircleSummary {
  id: number
  name: string
  purpose: CirclePurpose
  memberCount: number
  isOwner: boolean
  myRank: number
  goal: number
  weeklyXp: number
  discoverable: boolean
}

export interface CircleInvitePreview {
  id: number
  name: string
  purpose: CirclePurpose
  memberCount: number
  full: boolean
  alreadyMember: boolean
}

export interface CircleMemberItem {
  userId: number
  name: string
  rank: number
  weeklyXp: number
  doneToday: boolean
  dailyGoal: number
  isMe: boolean
  isOwner: boolean
  /** The viewer already encouraged this member today. */
  encouragedToday: boolean
  /** This member received the most encouragements allowed today. */
  inboxFull: boolean
}

export interface CircleEncouragementItem {
  phraseId: EncouragementPhrase
  fromName: string
}

export interface CirclePendingRequestItem {
  userId: number
  name: string
  requestedAt: string
}

export interface CircleDetailResponse {
  id: number
  name: string
  purpose: CirclePurpose
  memberCount: number
  isOwner: boolean
  inviteCode: string | null
  discoverable: boolean
  weeklyGoal: number
  weeklyXp: number
  members: CircleMemberItem[]
  pendingRequests: CirclePendingRequestItem[]
  /** Encouragements the viewer received in this circle today. */
  encouragements: CircleEncouragementItem[]
}

export interface CircleNearbyItem {
  id: number
  name: string
  purpose: Exclude<CirclePurpose, 'family'>
  memberCount: number
  distanceKm: number
  requested: boolean
  alreadyMember: boolean
}

export type NearbyPlaceKind = 'mosque' | 'halal'

/** Makan's halal level for a food place (set by Makan's reviewers, not by this app). */
export type HalalLevel = 'certified' | 'fully-halal' | 'partly-halal' | 'no-meat' | 'unknown'

/** What a user can report about a Makan place; Makan's reviewers decide what changes. */
export type PlaceReportIssue = 'halal' | 'closed' | 'location' | 'other'

export interface PlaceReportRequest {
  placeId: string
  issue: PlaceReportIssue
  details?: string
}

/** A nearby mosque or halal place, from Makan (Isnaad's places data) or OpenStreetMap. */
export interface NearbyPlace {
  name: string
  lat: number
  lon: number
  address?: string
  distanceKm: number
  source: 'makan' | 'osm'
  /** Makan only: checked by the Makan team or a halal certificate. */
  verified?: boolean
  /** Makan only: the place's id, for reports. */
  makanId?: string
  /** Makan food places only. */
  halalLevel?: HalalLevel
}

export interface NearbyPlacesResponse {
  places: NearbyPlace[]
  /** Telegram link to add a missing place in Weam's bot, when configured. */
  suggestUrl: string | null
}

export interface LearnMorePassage {
  id: string
  text: string
  book: string
  author: string
  volume?: string | null
  page?: string | null
  url: string
}

export interface LearnMoreResponse {
  summary: string | null
  passages: LearnMorePassage[]
  cached: boolean
}

export type BadgeId =
  | 'first_lesson'
  | 'lessons_10'
  | 'streak_7'
  | 'streak_30'
  | 'xp_500'
  | 'hifz_1'
  | `journey_${JourneyId}`

export interface UserBadgeItem {
  id: BadgeId
  earned: boolean
}

export interface HeatmapDayItem {
  localDate: string
  xp: number
  status: DayStatus
}

export interface StatsHeatmapResponse {
  startDate: string
  endDate: string
  days: HeatmapDayItem[]
  badges: UserBadgeItem[]
}

export interface QuranSyncStatus {
  linked: boolean
  lastSyncAt: string | null
  /** Current Quran streak on Quran.com; null when unknown. */
  streakDays: number | null
}

export interface JourneyStateResponse {
  /** The journey running today, with the days ticked done this year. */
  active: { id: JourneyId; hijriYear: number; day: number; days: number; doneDays: number[] } | null
  upcoming: { id: JourneyId; startsInDays: number } | null
}

export interface LearnAskResponse {
  /** answer: passages found; none: nothing relevant; personal/offtopic: declined without a search. */
  kind: 'answer' | 'none' | 'personal' | 'offtopic'
  summary: string | null
  passages: LearnMorePassage[]
  /** Questions left today. */
  left: number
}
