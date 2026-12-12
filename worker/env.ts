import type { Context } from 'hono'

export interface WorkerBindings extends Omit<
  Env,
  | 'APP_URL'
  | 'ENV'
  | 'DEMO_MODE'
  | 'HIJRI_OFFSET_DAYS'
  | 'QF_ENV'
  | 'ALLOW_UNREVIEWED'
  | 'VAPID_PUBLIC_KEY'
  | 'MAKAN_API'
  | 'MAKAN_BOT_USERNAME'
> {
  APP_URL: string
  ENV: string
  DEMO_MODE: string
  HIJRI_OFFSET_DAYS: string
  QF_ENV: string
  ALLOW_UNREVIEWED: string
  VAPID_PUBLIC_KEY: string
  QF_CLIENT_ID?: string
  QF_CLIENT_SECRET?: string
  QAF_API_KEY?: string
  VAPID_PRIVATE_KEY?: string
  ADMIN_TOKEN?: string
  /** Makan, Isnaad's places data (service binding to `makan-api`), and its read key. */
  MAKAN_API?: Fetcher
  MAKAN_API_KEY?: string
  /** Weam's bot, where people add a missing place. */
  MAKAN_BOT_USERNAME?: string
}

export interface AuthUser {
  id: number
  lang: 'en' | 'am' | 'ar'
  tz: string
  nameMode: 'alias' | 'nickname' | 'quran'
  nickname: string | null
  alias: string
  seekerKind: 'brother' | 'sister' | null
  onboarded: boolean
  tokenHash: string
}

export interface AppVariables {
  user?: AuthUser
}

export interface WorkerEnv {
  Bindings: WorkerBindings
  Variables: AppVariables
}

export type AppContext = Context<WorkerEnv>
