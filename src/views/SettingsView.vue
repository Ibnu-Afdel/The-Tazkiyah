<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'
import { toast } from 'vue-sonner'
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
import Button from '@/components/ui/Button.vue'
import Card from '@/components/ui/Card.vue'
import Dialog from '@/components/ui/Dialog.vue'
import Switch from '@/components/ui/Switch.vue'
import { apiRequest } from '@/lib/api'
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
  await session.updateSettings({ reminder_hour: hour })
}

async function setStreakNudge(on: boolean): Promise<void> {
  await session.updateSettings({ streak_nudge: on })
}

onMounted(() => {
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
  if (session.user?.lang === lang) return
  await session.updateProfile({ lang })
}

async function setAppearance(appearance: Appearance): Promise<void> {
  if (session.settings?.appearance === appearance) return
  await session.updateSettings({ appearance })
}

async function setGoal(dailyGoal: DailyGoal): Promise<void> {
  if (session.settings?.dailyGoal === dailyGoal) return
  await session.updateSettings({ daily_goal: dailyGoal })
}

async function setEthiopian(show: boolean): Promise<void> {
  await session.updateSettings({ show_ethiopian: show })
}

async function setPrayerMethod(method: PrayerMethod): Promise<void> {
  if (session.settings?.prayerMethod === method) return
  await session.updateSettings({ prayer_method: method })
}

async function setAsrMethod(asr: AsrMethod): Promise<void> {
  if (session.settings?.asrMethod === asr) return
  await session.updateSettings({ asr_method: asr })
}

async function setHijriAdjust(adjust: -1 | 0 | 1): Promise<void> {
  if (session.settings?.hijriAdjust === adjust) return
  await session.updateSettings({ hijri_adjust: adjust })
}

async function toggleRamadanPreview(enabled: boolean): Promise<void> {
  await session.updateSettings({ ramadan_preview_day: enabled ? 5 : null })
}

async function setPreviewDay(day: number): Promise<void> {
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
    await session.refreshSession()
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
  <div class="space-y-4">
    <Card class="space-y-4">
      <h2 class="text-sm font-semibold text-[var(--muted)]">{{ t('settings.appSection') }}</h2>

      <div class="space-y-2">
        <p class="text-sm font-medium">{{ t('settings.language') }}</p>
        <div class="grid grid-cols-3 gap-2">
          <button
            v-for="item in languages"
            :key="item.id"
            type="button"
            class="min-h-[44px] rounded-[14px] border px-2 py-2 text-sm font-semibold transition-colors"
            :class="
              session.user?.lang === item.id
                ? 'border-[var(--accent)] bg-[var(--accent)]/12 text-[var(--accent)]'
                : 'border-[var(--hairline)] bg-[var(--bg)] text-[var(--text)]'
            "
            @click="setLanguage(item.id)"
          >
            {{ t(item.labelKey) }}
          </button>
        </div>
      </div>

      <div class="space-y-2">
        <p class="text-sm font-medium">{{ t('settings.appearance') }}</p>
        <div class="grid grid-cols-3 gap-2">
          <button
            v-for="mode in appearances"
            :key="mode"
            type="button"
            class="min-h-[44px] rounded-[14px] border px-2 py-2 text-sm font-semibold transition-colors"
            :class="
              session.settings?.appearance === mode
                ? 'border-[var(--accent)] bg-[var(--accent)]/12 text-[var(--accent)]'
                : 'border-[var(--hairline)] bg-[var(--bg)] text-[var(--text)]'
            "
            @click="setAppearance(mode)"
          >
            {{ t(`settings.appearances.${mode}`) }}
          </button>
        </div>
      </div>
    </Card>

    <Card class="space-y-3">
      <h2 class="text-sm font-semibold text-[var(--muted)]">{{ t('settings.practiceSection') }}</h2>
      <p class="text-sm font-medium">{{ t('settings.dailyGoal') }}</p>
      <div class="grid grid-cols-3 gap-2">
        <button
          v-for="goal in goals"
          :key="goal.value"
          type="button"
          :disabled="!session.online"
          class="min-h-[44px] rounded-[14px] border px-2 py-2 text-sm font-semibold tabular-nums transition-colors disabled:opacity-60"
          :class="
            session.settings?.dailyGoal === goal.value
              ? 'border-[var(--accent)] bg-[var(--accent)]/12 text-[var(--accent)]'
              : 'border-[var(--hairline)] bg-[var(--bg)] text-[var(--text)]'
          "
          @click="setGoal(goal.value)"
        >
          {{ t(goal.labelKey) }} ({{ goal.value }})
        </button>
      </div>

      <div class="flex flex-wrap items-center justify-between gap-3 pt-1">
        <div class="min-w-0 flex-1">
          <p class="text-sm font-medium">{{ t('today.restDayAction') }}</p>
          <p class="text-xs text-[var(--muted)]">{{ t('today.restRemaining', restRemaining) }}</p>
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

    <Card class="space-y-4">
      <h2 class="text-sm font-semibold text-[var(--muted)]">{{ t('settings.datesSection') }}</h2>
      <div class="space-y-2">
        <p class="text-sm font-medium">{{ t('settings.hijriAdjust') }}</p>
        <div class="grid grid-cols-3 gap-2">
          <button
            v-for="opt in hijriOffsets"
            :key="opt.value"
            type="button"
            class="min-h-[44px] rounded-[12px] border px-2 py-1.5 text-xs font-semibold tabular-nums transition-colors"
            :class="
              session.settings?.hijriAdjust === opt.value
                ? 'border-[var(--accent)] bg-[var(--accent)]/12 text-[var(--accent)]'
                : 'border-[var(--hairline)] bg-[var(--bg)] text-[var(--text)]'
            "
            @click="setHijriAdjust(opt.value)"
          >
            {{ t(opt.labelKey) }}
          </button>
        </div>
      </div>
      <div class="flex items-center justify-between gap-3">
        <span class="text-sm font-medium">{{ t('settings.showEthiopian') }}</span>
        <Switch
          :model-value="Boolean(session.settings?.showEthiopian)"
          :label="t('settings.showEthiopian')"
          @update:model-value="setEthiopian"
        />
      </div>
    </Card>

    <Card v-if="session.flags.demo" class="space-y-3">
      <div class="flex items-start justify-between gap-3">
        <div class="min-w-0">
          <h2 class="text-sm font-semibold text-[var(--text)]">
            {{ t('settings.ramadanPreviewTitle') }}
          </h2>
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
      <div v-if="session.settings?.ramadanPreviewDay != null" class="space-y-2 pt-1">
        <p class="text-xs font-medium text-[var(--muted)]">
          {{ t('settings.ramadanPreviewDayLabel') }}
        </p>
        <div class="flex flex-wrap gap-2">
          <button
            v-for="day in previewDays"
            :key="day"
            type="button"
            class="min-h-[44px] rounded-[12px] border px-3 py-1.5 text-xs font-semibold tabular-nums transition-colors"
            :class="
              session.settings?.ramadanPreviewDay === day
                ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
                : 'border-[var(--hairline)] bg-[var(--bg)] text-[var(--text)]'
            "
            @click="setPreviewDay(day)"
          >
            {{ t('settings.ramadanPreviewDayPill', { day }) }}
          </button>
        </div>
      </div>
    </Card>

    <Card class="space-y-4">
      <h2 class="text-sm font-semibold text-[var(--muted)]">{{ t('prayer.title') }}</h2>

      <div class="flex items-center justify-between gap-3">
        <div class="min-w-0">
          <p class="text-sm font-medium">{{ t('prayer.locationLabel') }}</p>
          <p class="truncate text-xs text-[var(--muted)]">{{ locationLabel }}</p>
        </div>
        <Button size="sm" variant="secondary" @click="locationOpen = true">
          {{ t('prayer.changeLocation') }}
        </Button>
      </div>

      <div class="space-y-2">
        <p class="text-sm font-medium">{{ t('prayer.methodLabel') }}</p>
        <div class="flex flex-wrap gap-2">
          <button
            v-for="m in prayerMethods"
            :key="m"
            type="button"
            class="min-h-[44px] rounded-[12px] border px-3.5 py-2 text-xs font-semibold transition-colors"
            :class="
              session.settings?.prayerMethod === m
                ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
                : 'border-[var(--hairline)] bg-[var(--bg)] text-[var(--text)]'
            "
            @click="setPrayerMethod(m)"
          >
            {{ t(`prayer.methods.${m}`) }}
          </button>
        </div>
      </div>

      <div class="space-y-2">
        <p class="text-sm font-medium">{{ t('prayer.asrLabel') }}</p>
        <div class="grid grid-cols-2 gap-2">
          <button
            v-for="a in asrMethods"
            :key="a"
            type="button"
            class="min-h-[44px] rounded-[14px] border px-3 py-2 text-sm font-semibold transition-colors"
            :class="
              session.settings?.asrMethod === a
                ? 'border-[var(--accent)] bg-[var(--accent)]/12 text-[var(--accent)]'
                : 'border-[var(--hairline)] bg-[var(--bg)] text-[var(--text)]'
            "
            @click="setAsrMethod(a)"
          >
            {{ t(`prayer.asr.${a}`) }}
          </button>
        </div>
      </div>
    </Card>

    <LocationPickerModal v-model:open="locationOpen" />

    <Card v-if="session.flags.push" class="space-y-4">
      <h2 class="text-sm font-semibold text-[var(--muted)]">{{ t('settings.remindersTitle') }}</h2>

      <p v-if="isIosNeedsInstall" class="text-xs text-[var(--muted)]">
        {{ t('settings.remindersIosHint') }}
      </p>

      <template v-else>
        <div class="flex items-center justify-between gap-3">
          <div class="min-w-0">
            <p class="text-sm font-medium">{{ t('settings.remindersEnable') }}</p>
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
          <div class="space-y-2">
            <p class="text-xs font-medium text-[var(--muted)]">{{ t('settings.reminderHour') }}</p>
            <div class="flex flex-wrap gap-1.5">
              <button
                v-for="h in reminderHours"
                :key="h"
                type="button"
                class="min-h-[36px] rounded-[10px] border px-2.5 text-xs font-semibold tabular-nums transition-colors"
                :class="
                  session.settings?.reminderHour === h
                    ? 'border-[var(--accent)] bg-[var(--accent)]/12 text-[var(--accent)]'
                    : 'border-[var(--hairline)] bg-[var(--bg)] text-[var(--text)]'
                "
                @click="setReminderHour(h)"
              >
                <span dir="ltr">{{ `${String(h).padStart(2, '0')}:00` }}</span>
              </button>
            </div>
          </div>

          <div class="flex items-center justify-between gap-3">
            <span class="text-sm font-medium">{{ t('settings.streakNudge') }}</span>
            <Switch
              :model-value="Boolean(session.settings?.streakNudge)"
              :label="t('settings.streakNudge')"
              @update:model-value="setStreakNudge"
            />
          </div>
        </template>
      </template>
    </Card>

    <Card class="space-y-4">
      <h2 class="text-sm font-semibold text-[var(--muted)]">{{ t('settings.boardNameTitle') }}</h2>
      <div class="flex flex-wrap gap-2">
        <button
          type="button"
          :disabled="!session.online || savingName"
          class="min-h-[44px] max-w-full truncate rounded-[12px] border px-3 py-1.5 text-xs font-semibold transition-colors"
          :class="
            session.user?.nameMode === 'alias'
              ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
              : 'border-[var(--hairline)] bg-[var(--bg)] text-[var(--text)]'
          "
          @click="setNameMode('alias')"
        >
          {{ session.user?.alias }}
        </button>
        <button
          type="button"
          :disabled="!session.online || savingName"
          class="min-h-[44px] max-w-full truncate rounded-[12px] border px-3 py-1.5 text-xs font-semibold transition-colors"
          :class="
            session.user?.nameMode === 'nickname'
              ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
              : 'border-[var(--hairline)] bg-[var(--bg)] text-[var(--text)]'
          "
          @click="setNameMode('nickname')"
        >
          {{ t('settings.nicknameOption') }}
        </button>
        <button
          v-if="session.user?.quranName"
          type="button"
          :disabled="!session.online || savingName"
          class="min-h-[44px] max-w-full truncate rounded-[12px] border px-3 py-1.5 text-xs font-semibold transition-colors"
          :class="
            session.user?.nameMode === 'quran'
              ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
              : 'border-[var(--hairline)] bg-[var(--bg)] text-[var(--text)]'
          "
          @click="setNameMode('quran')"
        >
          {{ session.user.quranName }}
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
          class="min-h-[44px] min-w-0 flex-1 rounded-[12px] border border-[var(--hairline)] bg-[var(--bg)] px-3 text-base text-[var(--text)]"
        />
        <Button
          type="submit"
          size="sm"
          variant="secondary"
          :disabled="!session.online || savingName"
        >
          {{ t('ramadan.khatmSavePages') }}
        </Button>
      </form>
    </Card>

    <Card class="space-y-3">
      <h2 class="text-sm font-semibold text-[var(--muted)]">{{ t('settings.accountSection') }}</h2>
      <p class="text-xs text-[var(--muted)]">
        {{ t('settings.guestHint') }}
        <template v-if="session.flags.quranId">{{ ` ${t('settings.connectSyncHint')}` }}</template>
      </p>

      <div v-if="session.flags.quranId" class="pt-1">
        <div v-if="session.user?.quranName" class="flex items-center justify-between gap-2">
          <p class="truncate text-xs font-medium text-[var(--text)]">
            {{ t('settings.quranConnectedAs', { name: session.user.quranName }) }}
          </p>
          <Button size="sm" variant="secondary" :disabled="quranBusy" @click="disconnectQuranCom">
            {{ t('settings.disconnectQuran') }}
          </Button>
        </div>
        <Button v-else size="sm" variant="secondary" :disabled="quranBusy" @click="connectQuranCom">
          {{ t('settings.connectQuran') }}
        </Button>
      </div>

      <div class="flex flex-col gap-2 pt-2 sm:flex-row">
        <Button variant="secondary" size="sm" class="flex-1" @click="handleSignOut">
          {{ t('me.signOut') }}
        </Button>
        <Button
          variant="ghost"
          size="sm"
          class="flex-1 text-[var(--danger)]"
          @click="confirmDelete = true"
        >
          {{ t('me.deleteAccount') }}
        </Button>
      </div>
    </Card>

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
          {{ t('me.deleteConfirmAction') }}
        </Button>
      </div>
    </Dialog>
  </div>
</template>
