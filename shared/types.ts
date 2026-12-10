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
    checkinDone: boolean
  }
  dates: CalendarDates
  contentVersion: string
  flags: FeatureFlags
  unseenIftarUpdates: number
  streakEvent?: 'freeze_used' | 'repair_opened' | 'streak_lost' | null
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
