export type Lang = 'en' | 'am' | 'ar'
export type Appearance = 'light' | 'dark' | 'auto'
export type DailyGoal = 20 | 30 | 50
export type PrayerMethod = 'MWL' | 'UQ' | 'EGY' | 'KHI' | 'ISNA'
export type AsrMethod = 'standard' | 'hanafi'
export type NameMode = 'alias' | 'nickname' | 'quran'
export type SeekerKind = 'brother' | 'sister'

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
