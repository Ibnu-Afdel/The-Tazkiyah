<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'
import { toast } from 'vue-sonner'
import IconCaretRight from '~icons/ph/caret-right'
import IconCheck from '~icons/ph/check'
import { MAX_REST_DAYS_PER_MONTH } from '@shared/constants'
import type {
  Appearance,
  AsrMethod,
  DailyGoal,
  Lang,
  NameMode,
  PrayerMethod,
  RestDayResponse,
} from '@shared/types'
import LocationPickerModal from '@/components/prayer/LocationPickerModal.vue'
import Badge from '@/components/ui/Badge.vue'
import Button from '@/components/ui/Button.vue'
import Card from '@/components/ui/Card.vue'
import Dialog from '@/components/ui/Dialog.vue'
import Switch from '@/components/ui/Switch.vue'
import { apiRequest } from '@/lib/api'
import { loadQuranSyncStatus, quranSyncStatus } from '@/lib/quranSync'
import { useSessionStore } from '@/stores/session'

const { t } = useI18n()
const router = useRouter()
const session = useSessionStore()

const locationOpen = ref(false)
const quranBusy = ref(false)
const pushBusy = ref(false)
const pushSubscribed = ref(false)
const savingName = ref(false)
const takingRest = ref(false)
const confirmDelete = ref(false)
const deleting = ref(false)
const nicknameInput = ref(session.user?.nickname ?? '')

// Picker sheets
const langSheetOpen = ref(false)
const appearanceSheetOpen = ref(false)
const goalSheetOpen = ref(false)
const hijriSheetOpen = ref(false)
const previewDaySheetOpen = ref(false)
const methodSheetOpen = ref(false)
const asrSheetOpen = ref(false)
const reminderHourSheetOpen = ref(false)
const boardNameSheetOpen = ref(false)

const isIosNeedsInstall = computed(() => {
  if (typeof navigator === 'undefined' || typeof window === 'undefined') return false
  const ua = navigator.userAgent
  const ios = /iPhone|iPad|iPod/i.test(ua)
  const standalone =
    window.matchMedia('(display-mode: standalone)').matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  return ios && !standalone
})

const reminderHours = [7, 9, 12, 17, 19, 20, 21]

function urlBase64ToUint8Array(base64String: string): Uint8Array<ArrayBuffer> {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4)
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/')
  const rawData = atob(base64)
  const buffer = new ArrayBuffer(rawData.length)
  const outputArray = new Uint8Array(buffer)
  for (let i = 0; i < rawData.length; i++) {
    outputArray[i] = rawData.charCodeAt(i)
  }
  return outputArray
}

async function checkPushStatus(): Promise<void> {
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return
  try {
    const reg = await navigator.serviceWorker.ready
    const sub = await reg.pushManager?.getSubscription()
    pushSubscribed.value = Boolean(sub)
  } catch {
    pushSubscribed.value = false
  }
}

async function togglePush(enable: boolean): Promise<void> {
  if (pushBusy.value) return
  pushBusy.value = true
  try {
    if (!enable) {
      const reg = await navigator.serviceWorker?.ready
      const sub = await reg?.pushManager?.getSubscription()
      if (sub) {
        await apiRequest('/push/subscribe', {
          method: 'DELETE',
          body: JSON.stringify({ endpoint: sub.endpoint }),
        })
        await sub.unsubscribe()
      }
      await session.updateSettings({ reminder_hour: null })
      pushSubscribed.value = false
      toast.success(t('settings.saved'))
      return
    }

    if (!('Notification' in window) || !('serviceWorker' in navigator) || !session.vapidPublicKey) {
      toast.error(t('settings.remindersUnsupported'))
      return
    }
    const permission = await Notification.requestPermission()
    if (permission !== 'granted') {
      toast.error(t('settings.remindersDenied'))
      return
    }
    const reg = await navigator.serviceWorker.ready
    let sub = await reg.pushManager.getSubscription()
    if (!sub) {
      sub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(session.vapidPublicKey),
      })
    }
    const json = sub.toJSON()
    if (!json.endpoint || !json.keys?.p256dh || !json.keys?.auth) {
      toast.error(t('settings.remindersUnsupported'))
      return
    }
    await apiRequest('/push/subscribe', {
      method: 'POST',
      body: JSON.stringify({
        endpoint: json.endpoint,
        keys: { p256dh: json.keys.p256dh, auth: json.keys.auth },
      }),
    })
    if (session.settings?.reminderHour === null) {
      await session.updateSettings({ reminder_hour: 19 })
    }
    pushSubscribed.value = true
    toast.success(t('settings.saved'))
  } catch {
    toast.error(t('settings.saveFailed'))
  } finally {
    pushBusy.value = false
  }
}

async function setReminderHour(hour: number): Promise<void> {
  reminderHourSheetOpen.value = false
  await session.updateSettings({ reminder_hour: hour })
}

async function setStreakNudge(on: boolean): Promise<void> {
  await session.updateSettings({ streak_nudge: on })
}

const quranLinked = computed(
  () => Boolean(session.user?.quranName) || quranSyncStatus.value?.linked === true,
)

function formatSyncTime(iso: string): string {
  return new Date(iso).toLocaleString(session.user?.lang ?? 'en', {
    dateStyle: 'medium',
    timeStyle: 'short',
  })
}

onMounted(() => {
  void loadQuranSyncStatus(true)
  if (session.flags.push) {
    void checkPushStatus()
  }
})

const languages: { id: Lang; labelKey: string }[] = [
  { id: 'en', labelKey: 'langs.en' },
  { id: 'am', labelKey: 'langs.am' },
  { id: 'ar', labelKey: 'langs.ar' },
]

const appearances: Appearance[] = ['auto', 'light', 'dark']
const goals: { value: DailyGoal; labelKey: string }[] = [
  { value: 20, labelKey: 'goals.light.label' },
  { value: 30, labelKey: 'goals.steady.label' },
  { value: 50, labelKey: 'goals.serious.label' },
]
const prayerMethods: PrayerMethod[] = ['MWL', 'UQ', 'EGY', 'KHI', 'ISNA']
const asrMethods: AsrMethod[] = ['standard', 'hanafi']
const hijriOffsets: { value: -1 | 0 | 1; labelKey: string }[] = [
  { value: -1, labelKey: 'settings.hijriAdjustOptions.minus1' },
  { value: 0, labelKey: 'settings.hijriAdjustOptions.zero' },
  { value: 1, labelKey: 'settings.hijriAdjustOptions.plus1' },
]
const previewDays = [1, 5, 15, 21, 27, 29, 30]

const currentLanguageLabel = computed(() => {
  const found = languages.find((l) => l.id === session.user?.lang)
  return found ? t(found.labelKey) : ''
})

const currentAppearanceLabel = computed(() => {
  const mode = session.settings?.appearance ?? 'auto'
  return t(`settings.appearances.${mode}`)
})

const currentGoalLabel = computed(() => {
  const val = session.settings?.dailyGoal ?? 30
  const found = goals.find((g) => g.value === val)
  return found ? `${t(found.labelKey)} (${val})` : String(val)
})

const currentHijriLabel = computed(() => {
  const val = session.settings?.hijriAdjust ?? 0
  const found = hijriOffsets.find((o) => o.value === val)
  return found ? t(found.labelKey) : '0'
})

const currentPrayerMethodLabel = computed(() => {
  const m = session.settings?.prayerMethod ?? 'MWL'
  return t(`prayer.methods.${m}`)
})

const currentAsrLabel = computed(() => {
  const a = session.settings?.asrMethod ?? 'standard'
  return t(`prayer.asr.${a}`)
})

const currentReminderHourLabel = computed(() => {
  const h = session.settings?.reminderHour ?? 19
  return `${String(h).padStart(2, '0')}:00`
})

const locationLabel = computed(() => {
  const s = session.settings
  if (!s) return ''
  if (s.prayerCity) return s.prayerCity
  if (s.prayerLat !== null && s.prayerLon !== null) {
    return `${s.prayerLat.toFixed(2)}, ${s.prayerLon.toFixed(2)}`
  }
  return t('prayer.setLocation')
})

async function setLanguage(lang: Lang): Promise<void> {
  langSheetOpen.value = false
  if (session.user?.lang === lang) return
  await session.updateProfile({ lang })
}

async function setAppearance(appearance: Appearance): Promise<void> {
  appearanceSheetOpen.value = false
  if (session.settings?.appearance === appearance) return
  await session.updateSettings({ appearance })
}

async function setGoal(dailyGoal: DailyGoal): Promise<void> {
  goalSheetOpen.value = false
  if (session.settings?.dailyGoal === dailyGoal) return
  await session.updateSettings({ daily_goal: dailyGoal })
}

async function setEthiopian(show: boolean): Promise<void> {
  await session.updateSettings({ show_ethiopian: show })
}

async function setPrayerMethod(method: PrayerMethod): Promise<void> {
  methodSheetOpen.value = false
  if (session.settings?.prayerMethod === method) return
  await session.updateSettings({ prayer_method: method })
}

async function setAsrMethod(asr: AsrMethod): Promise<void> {
  asrSheetOpen.value = false
  if (session.settings?.asrMethod === asr) return
  await session.updateSettings({ asr_method: asr })
}

async function setHijriAdjust(adjust: -1 | 0 | 1): Promise<void> {
  hijriSheetOpen.value = false
  if (session.settings?.hijriAdjust === adjust) return
  await session.updateSettings({ hijri_adjust: adjust })
}

async function toggleRamadanPreview(enabled: boolean): Promise<void> {
  await session.updateSettings({ ramadan_preview_day: enabled ? 5 : null })
}

async function setPreviewDay(day: number): Promise<void> {
  previewDaySheetOpen.value = false
  if (session.settings?.ramadanPreviewDay === day) return
  await session.updateSettings({ ramadan_preview_day: day })
}

async function connectQuranCom(): Promise<void> {
  if (quranBusy.value) return
  quranBusy.value = true
  try {
    const res = await apiRequest<{ url: string }>('/auth/quran/start?json=1')
    window.location.href = res.url
  } catch {
    toast.error(t('settings.quranAuthFailed'))
    quranBusy.value = false
  }
}

async function disconnectQuranCom(): Promise<void> {
  if (quranBusy.value) return
  quranBusy.value = true
  try {
    await apiRequest('/auth/quran', { method: 'DELETE' })
    await Promise.all([session.refreshSession(), loadQuranSyncStatus(true)])
    toast.success(t('settings.quranDisconnected'))
  } catch {
    toast.error(t('settings.saveFailed'))
  } finally {
    quranBusy.value = false
  }
}

const restRemaining = computed(() =>
  Math.max(0, MAX_REST_DAYS_PER_MONTH - (session.stats?.restUsed ?? 0)),
)
const canTakeRest = computed(() => {
  if (!session.online || !session.today) return false
  if (session.today.status === 'met' || session.today.status === 'rest') return false
  return restRemaining.value > 0
})

async function handleRestDay(): Promise<void> {
  if (takingRest.value) return
  takingRest.value = true
  try {
    const res = await apiRequest<RestDayResponse>('/streak/rest-day', { method: 'POST' })
    session.stats = res.streak
    if (session.today) {
      session.today = { ...session.today, status: 'rest' }
    }
    toast.success(t('today.restTakenToday'))
  } catch (err) {
    toast.error(err instanceof Error ? err.message : t('settings.saveFailed'))
  } finally {
    takingRest.value = false
  }
}

async function setNameMode(mode: NameMode): Promise<void> {
  if (savingName.value) return
  savingName.value = true
  try {
    await session.updateProfile({
      name_mode: mode,
      ...(mode === 'nickname' ? { nickname: nicknameInput.value.trim() } : {}),
    })
    toast.success(t('settings.saved'))
    if (mode !== 'nickname') {
      boardNameSheetOpen.value = false
    }
  } catch {
    // Error & rollback handled in updateProfile
  } finally {
    savingName.value = false
  }
}

async function saveNickname(): Promise<void> {
  if (savingName.value) return
  savingName.value = true
  try {
    await session.updateProfile({ name_mode: 'nickname', nickname: nicknameInput.value.trim() })
    toast.success(t('settings.saved'))
    boardNameSheetOpen.value = false
  } catch {
    // Error & rollback handled in updateProfile
  } finally {
    savingName.value = false
  }
}

async function handleSignOut(): Promise<void> {
  await session.logout()
  await router.replace({ name: 'welcome' })
}

async function handleDeleteAccount(): Promise<void> {
  deleting.value = true
  try {
    await session.deleteAccount()
    confirmDelete.value = false
    await router.replace({ name: 'welcome' })
  } finally {
    deleting.value = false
  }
}
</script>

<template>
  <div class="space-y-5">
    <!-- App section -->
    <section class="space-y-2">
      <h2 class="px-1 text-xs font-semibold uppercase tracking-wide text-[var(--muted)]">
        {{ t('settings.appSection') }}
      </h2>
      <Card padding="none" class="divide-y divide-[var(--hairline)] overflow-hidden">
        <button
          type="button"
          class="press-row flex min-h-[54px] w-full items-center justify-between gap-3 px-4 py-3 text-start"
          @click="langSheetOpen = true"
        >
          <span class="text-sm font-medium text-[var(--text)]">{{ t('settings.language') }}</span>
          <span class="flex shrink-0 items-center gap-1.5 text-sm font-medium text-[var(--accent)]">
            <span>{{ currentLanguageLabel }}</span>
            <IconCaretRight class="h-4 w-4 text-[var(--muted)] rtl:rotate-180" />
          </span>
        </button>

        <button
          type="button"
          class="press-row flex min-h-[54px] w-full items-center justify-between gap-3 px-4 py-3 text-start"
          @click="appearanceSheetOpen = true"
        >
          <span class="text-sm font-medium text-[var(--text)]">{{ t('settings.appearance') }}</span>
          <span class="flex shrink-0 items-center gap-1.5 text-sm font-medium text-[var(--accent)]">
            <span>{{ currentAppearanceLabel }}</span>
            <IconCaretRight class="h-4 w-4 text-[var(--muted)] rtl:rotate-180" />
          </span>
        </button>
      </Card>
    </section>

    <!-- Practice section -->
    <section class="space-y-2">
      <h2 class="px-1 text-xs font-semibold uppercase tracking-wide text-[var(--muted)]">
        {{ t('settings.practiceSection') }}
      </h2>
      <Card padding="none" class="divide-y divide-[var(--hairline)] overflow-hidden">
        <button
          type="button"
          :disabled="!session.online"
          class="press-row flex min-h-[54px] w-full items-center justify-between gap-3 px-4 py-3 text-start disabled:opacity-60"
          @click="goalSheetOpen = true"
        >
          <span class="text-sm font-medium text-[var(--text)]">{{ t('settings.dailyGoal') }}</span>
          <span
            class="flex shrink-0 items-center gap-1.5 text-sm font-medium tabular-nums text-[var(--accent)]"
          >
            <span>{{ currentGoalLabel }}</span>
            <IconCaretRight class="h-4 w-4 text-[var(--muted)] rtl:rotate-180" />
          </span>
        </button>

        <div class="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
          <div class="min-w-0 flex-1">
            <p class="text-sm font-medium text-[var(--text)]">{{ t('today.restDayAction') }}</p>
            <p class="text-xs text-[var(--muted)]">
              {{ t('today.restRemaining', restRemaining) }}
            </p>
          </div>
          <Button
            size="sm"
            variant="secondary"
            class="shrink-0"
            :disabled="!canTakeRest || takingRest"
            @click="handleRestDay"
          >
            {{ t('today.restDayAction') }}
          </Button>
        </div>
      </Card>
    </section>

    <!-- Prayer section -->
    <section class="space-y-2">
      <h2 class="px-1 text-xs font-semibold uppercase tracking-wide text-[var(--muted)]">
        {{ t('prayer.title') }}
      </h2>
      <Card padding="none" class="divide-y divide-[var(--hairline)] overflow-hidden">
        <button
          type="button"
          class="press-row flex min-h-[54px] w-full items-center justify-between gap-3 px-4 py-3 text-start"
          @click="locationOpen = true"
        >
          <span class="shrink-0 text-sm font-medium text-[var(--text)]">{{
            t('prayer.locationLabel')
          }}</span>
          <span
            class="flex min-w-0 max-w-[60%] items-center gap-1.5 text-sm font-medium text-[var(--accent)]"
          >
            <span class="truncate">{{ locationLabel }}</span>
            <IconCaretRight class="h-4 w-4 shrink-0 text-[var(--muted)] rtl:rotate-180" />
          </span>
        </button>

        <button
          type="button"
          class="press-row flex min-h-[54px] w-full items-center justify-between gap-3 px-4 py-3 text-start"
          @click="methodSheetOpen = true"
        >
          <span class="shrink-0 text-sm font-medium text-[var(--text)]">{{
            t('prayer.methodLabel')
          }}</span>
          <span
            class="flex min-w-0 max-w-[55%] items-center gap-1.5 text-sm font-medium text-[var(--accent)]"
          >
            <span class="truncate">{{ currentPrayerMethodLabel }}</span>
            <IconCaretRight class="h-4 w-4 shrink-0 text-[var(--muted)] rtl:rotate-180" />
          </span>
        </button>

        <button
          type="button"
          class="press-row flex min-h-[54px] w-full items-center justify-between gap-3 px-4 py-3 text-start"
          @click="asrSheetOpen = true"
        >
          <span class="text-sm font-medium text-[var(--text)]">{{ t('prayer.asrLabel') }}</span>
          <span class="flex shrink-0 items-center gap-1.5 text-sm font-medium text-[var(--accent)]">
            <span>{{ currentAsrLabel }}</span>
            <IconCaretRight class="h-4 w-4 text-[var(--muted)] rtl:rotate-180" />
          </span>
        </button>
      </Card>
    </section>

    <!-- Dates & Calendar section -->
    <section class="space-y-2">
      <h2 class="px-1 text-xs font-semibold uppercase tracking-wide text-[var(--muted)]">
        {{ t('settings.datesSection') }}
      </h2>
      <Card padding="none" class="divide-y divide-[var(--hairline)] overflow-hidden">
        <button
          type="button"
          class="press-row flex min-h-[54px] w-full items-center justify-between gap-3 px-4 py-3 text-start"
          @click="hijriSheetOpen = true"
        >
          <span class="text-sm font-medium text-[var(--text)]">{{
            t('settings.hijriAdjust')
          }}</span>
          <span
            class="flex shrink-0 items-center gap-1.5 text-sm font-medium tabular-nums text-[var(--accent)]"
          >
            <span>{{ currentHijriLabel }}</span>
            <IconCaretRight class="h-4 w-4 text-[var(--muted)] rtl:rotate-180" />
          </span>
        </button>

        <div class="flex min-h-[54px] items-center justify-between gap-3 px-4 py-2.5">
          <span class="text-sm font-medium text-[var(--text)]">{{
            t('settings.showEthiopian')
          }}</span>
          <Switch
            :model-value="Boolean(session.settings?.showEthiopian)"
            :label="t('settings.showEthiopian')"
            @update:model-value="setEthiopian"
          />
        </div>

        <template v-if="session.flags.demo">
          <div class="flex min-h-[54px] items-center justify-between gap-3 px-4 py-3">
            <div class="min-w-0 flex-1">
              <p class="text-sm font-medium text-[var(--text)]">
                {{ t('settings.ramadanPreviewTitle') }}
              </p>
              <p class="mt-0.5 text-xs text-[var(--muted)]">
                {{ t('settings.ramadanPreviewDesc') }}
              </p>
            </div>
            <Switch
              :model-value="session.settings?.ramadanPreviewDay != null"
              :label="t('settings.ramadanPreviewToggle')"
              @update:model-value="toggleRamadanPreview"
            />
          </div>

          <button
            v-if="session.settings?.ramadanPreviewDay != null"
            type="button"
            class="press-row flex min-h-[54px] w-full items-center justify-between gap-3 px-4 py-3 text-start"
            @click="previewDaySheetOpen = true"
          >
            <span class="text-sm font-medium text-[var(--text)]">{{
              t('settings.ramadanPreviewDayLabel')
            }}</span>
            <span
              class="flex shrink-0 items-center gap-1.5 text-sm font-medium tabular-nums text-[var(--accent)]"
            >
              <span>{{
                t('settings.ramadanPreviewDayPill', { day: session.settings.ramadanPreviewDay })
              }}</span>
              <IconCaretRight class="h-4 w-4 text-[var(--muted)] rtl:rotate-180" />
            </span>
          </button>
        </template>
      </Card>
    </section>

    <!-- Reminders section -->
    <section v-if="session.flags.push" class="space-y-2">
      <h2 class="px-1 text-xs font-semibold uppercase tracking-wide text-[var(--muted)]">
        {{ t('settings.remindersTitle') }}
      </h2>
      <Card padding="none" class="divide-y divide-[var(--hairline)] overflow-hidden">
        <p v-if="isIosNeedsInstall" class="px-4 py-3 text-xs text-[var(--muted)]">
          {{ t('settings.remindersIosHint') }}
        </p>

        <template v-else>
          <div class="flex min-h-[54px] items-center justify-between gap-3 px-4 py-3">
            <div class="min-w-0 flex-1">
              <p class="text-sm font-medium text-[var(--text)]">
                {{ t('settings.remindersEnable') }}
              </p>
              <p class="text-xs text-[var(--muted)]">{{ t('settings.remindersSubtitle') }}</p>
            </div>
            <Switch
              :model-value="pushSubscribed"
              :label="t('settings.remindersEnable')"
              :disabled="pushBusy"
              @update:model-value="togglePush"
            />
          </div>

          <template v-if="pushSubscribed">
            <button
              type="button"
              class="press-row flex min-h-[54px] w-full items-center justify-between gap-3 px-4 py-3 text-start"
              @click="reminderHourSheetOpen = true"
            >
              <span class="text-sm font-medium text-[var(--text)]">{{
                t('settings.reminderHour')
              }}</span>
              <span
                class="flex shrink-0 items-center gap-1.5 text-sm font-medium tabular-nums text-[var(--accent)]"
              >
                <span dir="ltr">{{ currentReminderHourLabel }}</span>
                <IconCaretRight class="h-4 w-4 text-[var(--muted)] rtl:rotate-180" />
              </span>
            </button>

            <div class="flex min-h-[54px] items-center justify-between gap-3 px-4 py-2.5">
              <span class="text-sm font-medium text-[var(--text)]">{{
                t('settings.streakNudge')
              }}</span>
              <Switch
                :model-value="Boolean(session.settings?.streakNudge)"
                :label="t('settings.streakNudge')"
                @update:model-value="setStreakNudge"
              />
            </div>
          </template>
        </template>
      </Card>
    </section>

    <!-- Account & Profile section -->
    <section class="space-y-2">
      <h2 class="px-1 text-xs font-semibold uppercase tracking-wide text-[var(--muted)]">
        {{ t('settings.accountSection') }}
      </h2>
      <Card padding="none" class="divide-y divide-[var(--hairline)] overflow-hidden">
        <button
          type="button"
          class="press-row flex min-h-[54px] w-full items-center justify-between gap-3 px-4 py-3 text-start"
          @click="boardNameSheetOpen = true"
        >
          <span class="shrink-0 text-sm font-medium text-[var(--text)]">{{
            t('settings.boardNameTitle')
          }}</span>
          <span
            class="flex min-w-0 max-w-[55%] items-center gap-1.5 text-sm font-medium text-[var(--accent)]"
          >
            <span dir="auto" class="truncate">{{ session.user?.displayName }}</span>
            <IconCaretRight class="h-4 w-4 shrink-0 text-[var(--muted)] rtl:rotate-180" />
          </span>
        </button>

        <div v-if="session.flags.quranId" class="space-y-2 px-4 py-3">
          <div class="flex flex-wrap items-center justify-between gap-3">
            <div v-if="quranLinked" class="min-w-0 flex-1">
              <p class="truncate text-sm font-medium">
                {{
                  session.user?.quranName
                    ? t('settings.quranConnectedAs', { name: session.user.quranName })
                    : t('settings.quranConnected')
                }}
              </p>
              <p class="text-xs text-[var(--muted)]">{{ t('settings.quranSyncOn') }}</p>
            </div>
            <p v-else class="min-w-0 flex-1 text-xs text-[var(--muted)]">
              {{ t('settings.connectSyncHint') }}
            </p>
            <Button
              v-if="quranLinked"
              size="sm"
              variant="secondary"
              :disabled="quranBusy"
              @click="disconnectQuranCom"
            >
              {{ t('settings.disconnectQuran') }}
            </Button>
            <Button
              v-else
              size="sm"
              variant="secondary"
              :disabled="quranBusy"
              @click="connectQuranCom"
            >
              {{ t('settings.connectQuran') }}
            </Button>
          </div>
          <div
            v-if="
              quranLinked && (quranSyncStatus?.streakDays != null || quranSyncStatus?.lastSyncAt)
            "
            class="flex flex-wrap gap-1.5"
          >
            <Badge v-if="quranSyncStatus?.streakDays != null" tone="flame">
              {{ t('settings.quranStreak', { n: quranSyncStatus.streakDays }) }}
            </Badge>
            <Badge v-if="quranSyncStatus?.lastSyncAt" tone="neutral">
              {{
                t('settings.quranLastSync', { when: formatSyncTime(quranSyncStatus.lastSyncAt) })
              }}
            </Badge>
          </div>
        </div>

        <div class="space-y-3 px-4 py-3">
          <p class="text-xs text-[var(--muted)]">
            {{ t('settings.guestHint') }}
          </p>
          <div class="flex flex-col gap-2 sm:flex-row">
            <Button variant="secondary" size="sm" class="flex-1" @click="handleSignOut">
              {{ t('me.signOut') }}
            </Button>
            <Button variant="soft-danger" size="sm" class="flex-1" @click="confirmDelete = true">
              {{ t('me.deleteAccount') }}
            </Button>
          </div>
        </div>
      </Card>
    </section>

    <LocationPickerModal v-model:open="locationOpen" />

    <!-- Sheet: Language -->
    <Dialog v-model:open="langSheetOpen" :sheet="true" :title="t('settings.language')">
      <div class="divide-y divide-[var(--hairline)]">
        <button
          v-for="item in languages"
          :key="item.id"
          type="button"
          class="press-row flex min-h-[50px] w-full items-center justify-between gap-3 px-2 py-2.5 text-start text-sm"
          :class="
            session.user?.lang === item.id
              ? 'font-semibold text-[var(--accent)]'
              : 'font-medium text-[var(--text)]'
          "
          @click="setLanguage(item.id)"
        >
          <span>{{ t(item.labelKey) }}</span>
          <IconCheck v-if="session.user?.lang === item.id" class="h-4 w-4 text-[var(--accent)]" />
        </button>
      </div>
    </Dialog>

    <!-- Sheet: Appearance -->
    <Dialog v-model:open="appearanceSheetOpen" :sheet="true" :title="t('settings.appearance')">
      <div class="divide-y divide-[var(--hairline)]">
        <button
          v-for="mode in appearances"
          :key="mode"
          type="button"
          class="press-row flex min-h-[50px] w-full items-center justify-between gap-3 px-2 py-2.5 text-start text-sm"
          :class="
            session.settings?.appearance === mode
              ? 'font-semibold text-[var(--accent)]'
              : 'font-medium text-[var(--text)]'
          "
          @click="setAppearance(mode)"
        >
          <span>{{ t(`settings.appearances.${mode}`) }}</span>
          <IconCheck
            v-if="session.settings?.appearance === mode"
            class="h-4 w-4 text-[var(--accent)]"
          />
        </button>
      </div>
    </Dialog>

    <!-- Sheet: Daily Goal -->
    <Dialog v-model:open="goalSheetOpen" :sheet="true" :title="t('settings.dailyGoal')">
      <div class="divide-y divide-[var(--hairline)]">
        <button
          v-for="goal in goals"
          :key="goal.value"
          type="button"
          class="press-row flex min-h-[50px] w-full items-center justify-between gap-3 px-2 py-2.5 text-start text-sm tabular-nums"
          :class="
            session.settings?.dailyGoal === goal.value
              ? 'font-semibold text-[var(--accent)]'
              : 'font-medium text-[var(--text)]'
          "
          @click="setGoal(goal.value)"
        >
          <span>{{ t(goal.labelKey) }} ({{ goal.value }})</span>
          <IconCheck
            v-if="session.settings?.dailyGoal === goal.value"
            class="h-4 w-4 text-[var(--accent)]"
          />
        </button>
      </div>
    </Dialog>

    <!-- Sheet: Prayer Method -->
    <Dialog v-model:open="methodSheetOpen" :sheet="true" :title="t('prayer.methodLabel')">
      <div class="divide-y divide-[var(--hairline)]">
        <button
          v-for="m in prayerMethods"
          :key="m"
          type="button"
          class="press-row flex min-h-[50px] w-full items-center justify-between gap-3 px-2 py-2.5 text-start text-sm"
          :class="
            session.settings?.prayerMethod === m
              ? 'font-semibold text-[var(--accent)]'
              : 'font-medium text-[var(--text)]'
          "
          @click="setPrayerMethod(m)"
        >
          <span>{{ t(`prayer.methods.${m}`) }}</span>
          <IconCheck
            v-if="session.settings?.prayerMethod === m"
            class="h-4 w-4 text-[var(--accent)]"
          />
        </button>
      </div>
    </Dialog>

    <!-- Sheet: Asr Method -->
    <Dialog v-model:open="asrSheetOpen" :sheet="true" :title="t('prayer.asrLabel')">
      <div class="divide-y divide-[var(--hairline)]">
        <button
          v-for="a in asrMethods"
          :key="a"
          type="button"
          class="press-row flex min-h-[50px] w-full items-center justify-between gap-3 px-2 py-2.5 text-start text-sm"
          :class="
            session.settings?.asrMethod === a
              ? 'font-semibold text-[var(--accent)]'
              : 'font-medium text-[var(--text)]'
          "
          @click="setAsrMethod(a)"
        >
          <span>{{ t(`prayer.asr.${a}`) }}</span>
          <IconCheck
            v-if="session.settings?.asrMethod === a"
            class="h-4 w-4 text-[var(--accent)]"
          />
        </button>
      </div>
    </Dialog>

    <!-- Sheet: Hijri Offset -->
    <Dialog v-model:open="hijriSheetOpen" :sheet="true" :title="t('settings.hijriAdjust')">
      <div class="divide-y divide-[var(--hairline)]">
        <button
          v-for="opt in hijriOffsets"
          :key="opt.value"
          type="button"
          class="press-row flex min-h-[50px] w-full items-center justify-between gap-3 px-2 py-2.5 text-start text-sm tabular-nums"
          :class="
            session.settings?.hijriAdjust === opt.value
              ? 'font-semibold text-[var(--accent)]'
              : 'font-medium text-[var(--text)]'
          "
          @click="setHijriAdjust(opt.value)"
        >
          <span>{{ t(opt.labelKey) }}</span>
          <IconCheck
            v-if="session.settings?.hijriAdjust === opt.value"
            class="h-4 w-4 text-[var(--accent)]"
          />
        </button>
      </div>
    </Dialog>

    <!-- Sheet: Ramadan Preview Day -->
    <Dialog
      v-model:open="previewDaySheetOpen"
      :sheet="true"
      :title="t('settings.ramadanPreviewDayLabel')"
    >
      <div class="divide-y divide-[var(--hairline)]">
        <button
          v-for="day in previewDays"
          :key="day"
          type="button"
          class="press-row flex min-h-[50px] w-full items-center justify-between gap-3 px-2 py-2.5 text-start text-sm tabular-nums"
          :class="
            session.settings?.ramadanPreviewDay === day
              ? 'font-semibold text-[var(--accent)]'
              : 'font-medium text-[var(--text)]'
          "
          @click="setPreviewDay(day)"
        >
          <span>{{ t('settings.ramadanPreviewDayPill', { day }) }}</span>
          <IconCheck
            v-if="session.settings?.ramadanPreviewDay === day"
            class="h-4 w-4 text-[var(--accent)]"
          />
        </button>
      </div>
    </Dialog>

    <!-- Sheet: Reminder Hour -->
    <Dialog v-model:open="reminderHourSheetOpen" :sheet="true" :title="t('settings.reminderHour')">
      <div class="divide-y divide-[var(--hairline)]">
        <button
          v-for="h in reminderHours"
          :key="h"
          type="button"
          class="press-row flex min-h-[50px] w-full items-center justify-between gap-3 px-2 py-2.5 text-start text-sm tabular-nums"
          :class="
            session.settings?.reminderHour === h
              ? 'font-semibold text-[var(--accent)]'
              : 'font-medium text-[var(--text)]'
          "
          @click="setReminderHour(h)"
        >
          <span dir="ltr">{{ `${String(h).padStart(2, '0')}:00` }}</span>
          <IconCheck
            v-if="session.settings?.reminderHour === h"
            class="h-4 w-4 text-[var(--accent)]"
          />
        </button>
      </div>
    </Dialog>

    <!-- Sheet: Board Display Name -->
    <Dialog v-model:open="boardNameSheetOpen" :sheet="true" :title="t('settings.boardNameTitle')">
      <div class="space-y-4">
        <div
          class="divide-y divide-[var(--hairline)] overflow-hidden rounded-[14px] border border-[var(--hairline)] bg-[var(--bg)]"
        >
          <button
            type="button"
            :disabled="!session.online || savingName"
            class="press-row flex min-h-[48px] w-full items-center justify-between gap-3 px-3.5 py-2.5 text-start text-sm"
            :class="
              session.user?.nameMode === 'alias'
                ? 'bg-[var(--accent-soft)]/70 font-semibold text-[var(--accent)]'
                : 'font-medium text-[var(--text)]'
            "
            @click="setNameMode('alias')"
          >
            <span dir="auto" class="truncate">{{ session.user?.alias }}</span>
            <IconCheck
              v-if="session.user?.nameMode === 'alias'"
              class="h-4 w-4 shrink-0 text-[var(--accent)]"
            />
          </button>

          <button
            type="button"
            :disabled="!session.online || savingName"
            class="press-row flex min-h-[48px] w-full items-center justify-between gap-3 px-3.5 py-2.5 text-start text-sm"
            :class="
              session.user?.nameMode === 'nickname'
                ? 'bg-[var(--accent-soft)]/70 font-semibold text-[var(--accent)]'
                : 'font-medium text-[var(--text)]'
            "
            @click="setNameMode('nickname')"
          >
            <span>{{ t('settings.nicknameOption') }}</span>
            <IconCheck
              v-if="session.user?.nameMode === 'nickname'"
              class="h-4 w-4 shrink-0 text-[var(--accent)]"
            />
          </button>

          <button
            v-if="session.user?.quranName"
            type="button"
            :disabled="!session.online || savingName"
            class="press-row flex min-h-[48px] w-full items-center justify-between gap-3 px-3.5 py-2.5 text-start text-sm"
            :class="
              session.user?.nameMode === 'quran'
                ? 'bg-[var(--accent-soft)]/70 font-semibold text-[var(--accent)]'
                : 'font-medium text-[var(--text)]'
            "
            @click="setNameMode('quran')"
          >
            <span dir="auto" class="truncate">{{ session.user.quranName }}</span>
            <IconCheck
              v-if="session.user?.nameMode === 'quran'"
              class="h-4 w-4 shrink-0 text-[var(--accent)]"
            />
          </button>
        </div>

        <form class="flex items-center gap-2" @submit.prevent="saveNickname">
          <input
            v-model="nicknameInput"
            type="text"
            enterkeyhint="done"
            autocapitalize="words"
            minlength="3"
            maxlength="20"
            :placeholder="t('settings.nicknamePlaceholder')"
            :aria-label="t('settings.nicknameOption')"
            class="min-h-[44px] min-w-0 flex-1 rounded-[12px] border border-[var(--hairline)] bg-[var(--bg)] px-3 text-base text-[var(--text)] focus-visible:border-[var(--accent)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]/25"
          />
          <Button
            type="submit"
            size="sm"
            :disabled="!session.online || savingName || nicknameInput.trim().length < 3"
          >
            {{ t('ramadan.khatmSavePages') }}
          </Button>
        </form>
      </div>
    </Dialog>

    <!-- Sheet: Delete account confirmation -->
    <Dialog
      v-model:open="confirmDelete"
      sheet
      :title="t('me.deleteConfirmTitle')"
      :description="t('me.deleteConfirmBody')"
    >
      <div class="mt-4 flex flex-col gap-2 sm:flex-row sm:justify-end">
        <Button variant="secondary" @click="confirmDelete = false">
          {{ t('app.cancel') }}
        </Button>
        <Button variant="danger" :disabled="deleting" @click="handleDeleteAccount">
          <span
            v-if="deleting"
            aria-hidden="true"
            class="h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent"
          />
          <span>{{ t('me.deleteConfirmAction') }}</span>
        </Button>
      </div>
    </Dialog>
  </div>
</template>
