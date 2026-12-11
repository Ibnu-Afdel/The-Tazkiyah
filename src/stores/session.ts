import { computed, ref } from 'vue'
import { defineStore } from 'pinia'
import { toast } from 'vue-sonner'
import type {
  Appearance,
  AsrMethod,
  CalendarDates,
  DailyGoal,
  FeatureFlags,
  GuestAuthResponse,
  Lang,
  PrayerMethod,
  SessionResponse,
  UserProfile,
  UserSettings,
  UserStats,
  XpResult,
} from '@shared/types'
import { applyLanguage, detectInitialLang, i18n } from '@/i18n'
import { ApiClientError, apiRequest, getStoredToken, setStoredToken } from '@/lib/api'
import { clearLastReadPosition } from '@/lib/quranContent'
import { applyTheme } from '@/lib/theme'

const CACHE_KEY = 'tazkiyah_session_meta'
const VISIT_COUNT_KEY = 'tazkiyah_visit_count'

interface CachedMeta {
  user: UserProfile
  settings: UserSettings
  stats: UserStats
  today: SessionResponse['today']
  dates: CalendarDates
  contentVersion: string
  flags: FeatureFlags
}

export const useSessionStore = defineStore('session', () => {
  const token = ref<string | null>(getStoredToken())
  const user = ref<UserProfile | null>(null)
  const settings = ref<UserSettings | null>(null)
  const stats = ref<UserStats | null>(null)
  const today = ref<SessionResponse['today'] | null>(null)
  const dates = ref<CalendarDates | null>(null)
  const contentVersion = ref<string>('2026.12.09')
  const flags = ref<FeatureFlags>({
    learnMore: false,
    quranId: false,
    push: false,
    demo: true,
  })
  const unseenIftarUpdates = ref<number>(0)
  const vapidPublicKey = ref<string | null>(null)
  const ready = ref<boolean>(false)
  const loading = ref<boolean>(false)
  const online = ref<boolean>(typeof navigator !== 'undefined' ? navigator.onLine : true)
  const visitCount = ref<number>(0)

  const isAuthenticated = computed(() => Boolean(token.value && user.value))
  const isOnboarded = computed(() => Boolean(user.value?.onboarded))

  function getBrowserTimeZone(): string {
    try {
      return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'
    } catch {
      return 'UTC'
    }
  }

  function persistCachedMeta(): void {
    if (
      typeof localStorage === 'undefined' ||
      !user.value ||
      !settings.value ||
      !stats.value ||
      !today.value ||
      !dates.value
    ) {
      return
    }
    const payload: CachedMeta = {
      user: user.value,
      settings: settings.value,
      stats: stats.value,
      today: today.value,
      dates: dates.value,
      contentVersion: contentVersion.value,
      flags: flags.value,
    }
    localStorage.setItem(CACHE_KEY, JSON.stringify(payload))
  }

  function restoreCachedMeta(): boolean {
    if (typeof localStorage === 'undefined') return false
    const raw = localStorage.getItem(CACHE_KEY)
    if (!raw) return false
    try {
      const cached = JSON.parse(raw) as CachedMeta
      user.value = cached.user
      settings.value = cached.settings
      stats.value = cached.stats
      today.value = cached.today
      dates.value = cached.dates
      contentVersion.value = cached.contentVersion
      flags.value = cached.flags
      applyTheme(cached.settings.appearance)
      void applyLanguage(cached.user.lang)
      return true
    } catch {
      return false
    }
  }

  function applySessionPayload(res: SessionResponse): void {
    user.value = res.user
    settings.value = res.settings
    stats.value = res.stats
    today.value = res.today
    dates.value = res.dates
    contentVersion.value = res.contentVersion
    flags.value = res.flags
    vapidPublicKey.value = res.vapidPublicKey ?? null
    unseenIftarUpdates.value = res.unseenIftarUpdates
    applyTheme(res.settings.appearance)
    void applyLanguage(res.user.lang)
    persistCachedMeta()
  }

  function clearLocalSession(): void {
    token.value = null
    user.value = null
    settings.value = null
    stats.value = null
    today.value = null
    dates.value = null
    unseenIftarUpdates.value = 0
    vapidPublicKey.value = null
    setStoredToken(null)
    if (typeof localStorage !== 'undefined') {
      localStorage.removeItem(CACHE_KEY)
      localStorage.removeItem('tazkiyah_due_hifz')
      localStorage.removeItem('tazkiyah_circle_count')
    }
    clearLastReadPosition()
    applyTheme('auto')
    void import('@/stores/learn').then(({ useLearnStore }) => {
      useLearnStore().clearLearn()
    })
  }

  function bumpVisitCount(): void {
    if (typeof localStorage === 'undefined') return
    const current = Number(localStorage.getItem(VISIT_COUNT_KEY) ?? '0') || 0
    const next = current + 1
    visitCount.value = next
    localStorage.setItem(VISIT_COUNT_KEY, String(next))
  }

  async function refreshSession(): Promise<void> {
    if (!token.value) return
    const res = await apiRequest<SessionResponse>('/session', {
      method: 'POST',
      body: { tz: getBrowserTimeZone() },
    })
    applySessionPayload(res)
    void import('@/stores/learn').then(({ useLearnStore }) => {
      const learnStore = useLearnStore()
      if (learnStore.progress) {
        void learnStore.loadLearnData()
      }
    })
  }

  async function initSession(): Promise<void> {
    if (ready.value) return
    bumpVisitCount()

    const initialLang = detectInitialLang()
    await applyLanguage(initialLang)
    applyTheme('auto')

    const existingToken = getStoredToken()
    token.value = existingToken
    if (!existingToken) {
      ready.value = true
      return
    }

    loading.value = true
    try {
      const res = await apiRequest<SessionResponse>('/session', {
        method: 'POST',
        body: { tz: getBrowserTimeZone() },
      })
      applySessionPayload(res)
      if (res.unseenIftarUpdates > 0 && res.dates.hijri.month === 9) {
        toast.info(i18n.global.t('iftar.updatesToast', { count: res.unseenIftarUpdates }))
      }
    } catch (err) {
      if (
        err instanceof ApiClientError &&
        (err.status === 0 || err.status === 429 || err.status >= 500)
      ) {
        restoreCachedMeta()
      }
    } finally {
      loading.value = false
      ready.value = true
    }
  }

  async function startGuest(lang: Lang): Promise<UserProfile> {
    loading.value = true
    try {
      const auth = await apiRequest<GuestAuthResponse>('/auth/guest', {
        method: 'POST',
        auth: false,
        body: { lang, tz: getBrowserTimeZone() },
      })
      token.value = auth.token
      setStoredToken(auth.token)
      user.value = auth.user
      await applyLanguage(lang)

      const session = await apiRequest<SessionResponse>('/session', {
        method: 'POST',
        body: { tz: getBrowserTimeZone(), lang },
      })
      applySessionPayload(session)
      return session.user
    } finally {
      loading.value = false
    }
  }

  async function finishOnboarding(goal: DailyGoal): Promise<void> {
    if (!user.value || !settings.value) return
    await updateSettings({ daily_goal: goal })
    await updateProfile({ onboarded: true })
  }

  async function updateProfile(patch: {
    lang?: Lang
    name_mode?: UserProfile['nameMode']
    nickname?: string | null
    seeker_kind?: UserProfile['seekerKind']
    onboarded?: boolean
  }): Promise<void> {
    const prevUser = user.value ? { ...user.value } : null
    if (patch.lang && user.value) {
      user.value = { ...user.value, lang: patch.lang }
      await applyLanguage(patch.lang)
    }
    try {
      const res = await apiRequest<{ user: UserProfile }>('/me', {
        method: 'PATCH',
        body: patch,
      })
      user.value = res.user
      await applyLanguage(res.user.lang)
      persistCachedMeta()
    } catch (err) {
      if (prevUser) {
        user.value = prevUser
        await applyLanguage(prevUser.lang)
      }
      toast.error(
        err instanceof ApiClientError ? err.message : i18n.global.t('settings.saveFailed'),
      )
      throw err
    }
  }

  async function updateSettings(patch: {
    daily_goal?: DailyGoal
    appearance?: Appearance
    hijri_adjust?: -1 | 0 | 1
    prayer_lat?: number | null
    prayer_lon?: number | null
    prayer_city?: string | null
    prayer_method?: PrayerMethod
    asr_method?: AsrMethod
    show_ethiopian?: boolean
    reminder_hour?: number | null
    streak_nudge?: boolean
    ramadan_preview_day?: number | null
  }): Promise<void> {
    const prevSettings = settings.value ? { ...settings.value } : null
    if (settings.value) {
      settings.value = {
        ...settings.value,
        dailyGoal: patch.daily_goal ?? settings.value.dailyGoal,
        appearance: patch.appearance ?? settings.value.appearance,
        hijriAdjust: patch.hijri_adjust ?? settings.value.hijriAdjust,
        prayerLat: patch.prayer_lat !== undefined ? patch.prayer_lat : settings.value.prayerLat,
        prayerLon: patch.prayer_lon !== undefined ? patch.prayer_lon : settings.value.prayerLon,
        prayerCity: patch.prayer_city !== undefined ? patch.prayer_city : settings.value.prayerCity,
        prayerMethod: patch.prayer_method ?? settings.value.prayerMethod,
        asrMethod: patch.asr_method ?? settings.value.asrMethod,
        showEthiopian: patch.show_ethiopian ?? settings.value.showEthiopian,
        reminderHour:
          patch.reminder_hour !== undefined ? patch.reminder_hour : settings.value.reminderHour,
        streakNudge: patch.streak_nudge ?? settings.value.streakNudge,
        ramadanPreviewDay:
          patch.ramadan_preview_day !== undefined
            ? patch.ramadan_preview_day
            : settings.value.ramadanPreviewDay,
      }
      applyTheme(settings.value.appearance)
    }

    try {
      const res = await apiRequest<{ settings: UserSettings }>('/settings', {
        method: 'PUT',
        body: patch,
      })
      settings.value = res.settings
      applyTheme(res.settings.appearance)
      persistCachedMeta()
      if (patch.ramadan_preview_day !== undefined || patch.hijri_adjust !== undefined) {
        await refreshSession()
      }
    } catch (err) {
      if (prevSettings) {
        settings.value = prevSettings
        applyTheme(prevSettings.appearance)
      }
      toast.error(
        err instanceof ApiClientError ? err.message : i18n.global.t('settings.saveFailed'),
      )
      throw err
    }
  }

  async function logout(): Promise<void> {
    try {
      if (token.value) {
        await apiRequest('/auth/logout', { method: 'POST' })
      }
    } catch {
      // Ignore network failures on logout and still clear local state
    } finally {
      clearLocalSession()
    }
  }

  async function deleteAccount(): Promise<void> {
    await apiRequest('/me', { method: 'DELETE' })
    clearLocalSession()
  }

  function setOnline(value: boolean): void {
    online.value = value
  }

  function applyXpResult(result: XpResult): void {
    if (stats.value) {
      stats.value = {
        ...stats.value,
        xpTotal: result.xpTotal,
        level: result.level,
        streakCurrent: result.streak.current,
        streakBest: result.streak.best,
        freezes:
          result.streak.freezeEarned && stats.value.freezes < 3
            ? stats.value.freezes + 1
            : stats.value.freezes,
      }
    }
    if (today.value) {
      today.value = {
        ...today.value,
        xp: result.today.xp,
        goal: result.today.goal,
        status: result.today.status,
      }
    }
    persistCachedMeta()
  }

  async function checkIftarUpdates(
    options: { ack?: boolean; showToast?: boolean } = {},
  ): Promise<void> {
    if (!token.value || !online.value || dates.value?.hijri.month !== 9) return
    try {
      const qs = options.ack ? '?ack=1' : ''
      const res = await apiRequest<{ unseenCount: number }>(`/iftars/updates${qs}`)
      if (options.showToast && res.unseenCount > 0) {
        toast.info(i18n.global.t('iftar.updatesToast', { count: res.unseenCount }))
      }
      unseenIftarUpdates.value = res.unseenCount
    } catch {
      // Non-fatal background check
    }
  }

  return {
    token,
    user,
    settings,
    stats,
    today,
    dates,
    contentVersion,
    flags,
    vapidPublicKey,
    unseenIftarUpdates,
    ready,
    loading,
    online,
    visitCount,
    isAuthenticated,
    isOnboarded,
    initSession,
    refreshSession,
    startGuest,
    finishOnboarding,
    updateProfile,
    updateSettings,
    logout,
    deleteAccount,
    clearLocalSession,
    setOnline,
    applyXpResult,
    checkIftarUpdates,
  }
})
