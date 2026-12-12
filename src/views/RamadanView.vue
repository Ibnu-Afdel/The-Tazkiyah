<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'
import IconCheck from '~icons/ph/check'
import IconLock from '~icons/ph/lock'
import IconMapPin from '~icons/ph/map-pin'
import IconMoon from '~icons/ph/moon'
import IconPlay from '~icons/ph/play'
import IconSparkle from '~icons/ph/sparkle'
import { TOTAL_MUSHAF_PAGES } from '@shared/khatm'
import { khatmPageToTarget } from '@shared/mushafJuz'
import { computePrayerTimes, formatCountdown, formatPrayerClock } from '@shared/prayer'
import type { FastingStatus, RamadanDayEntry, RamadanHubResponse } from '@shared/types'
import LocationPickerModal from '@/components/prayer/LocationPickerModal.vue'
import QadaCard from '@/components/ramadan/QadaCard.vue'
import Badge from '@/components/ui/Badge.vue'
import Button from '@/components/ui/Button.vue'
import Card from '@/components/ui/Card.vue'
import Dialog from '@/components/ui/Dialog.vue'
import Progress from '@/components/ui/Progress.vue'
import Skeleton from '@/components/ui/Skeleton.vue'
import Switch from '@/components/ui/Switch.vue'
import { apiRequest } from '@/lib/api'
import { useLearnStore } from '@/stores/learn'
import { useSessionStore } from '@/stores/session'

const { t } = useI18n()
const router = useRouter()
const session = useSessionStore()
const learn = useLearnStore()

const data = ref<RamadanHubResponse | null>(null)
const loading = ref(true)
const loadError = ref(false)
const savingDay = ref(false)
const savingKhatm = ref(false)
const locationOpen = ref(false)
const selectedDay = ref<RamadanDayEntry | null>(null)
const pagesInput = ref(0)

const now = ref(new Date())
let timer: ReturnType<typeof setInterval> | null = null

async function fetchHub(): Promise<void> {
  loading.value = true
  loadError.value = false
  try {
    const res = await apiRequest<RamadanHubResponse>('/ramadan')
    data.value = res
    pagesInput.value = res.khatm.pagesRead
  } catch {
    loadError.value = true
  } finally {
    loading.value = false
  }
}

onMounted(() => {
  if (!learn.schedule) {
    void learn.loadLearnData()
  }
  void fetchHub()
  timer = setInterval(() => {
    now.value = new Date()
  }, 30_000)
})

onUnmounted(() => {
  if (timer) clearInterval(timer)
})

watch(
  () => [
    session.dates?.hijri.year,
    session.dates?.hijri.month,
    session.dates?.hijri.day,
    session.settings?.ramadanPreviewDay,
  ],
  () => {
    void fetchHub()
  },
)

const hasLocation = computed(
  () =>
    session.settings?.prayerLat !== null &&
    session.settings?.prayerLat !== undefined &&
    session.settings?.prayerLon !== null &&
    session.settings?.prayerLon !== undefined,
)

const todayPrayers = computed(() => {
  if (!hasLocation.value || !session.settings || !session.dates) return null
  return computePrayerTimes({
    lat: session.settings.prayerLat!,
    lon: session.settings.prayerLon!,
    localDate: session.dates.localDate,
    method: session.settings.prayerMethod,
    asrMethod: session.settings.asrMethod,
  })
})

const suhoorClock = computed(() => {
  if (!todayPrayers.value || !session.user) return ''
  return formatPrayerClock(todayPrayers.value.fajr, session.user.tz)
})

const iftarClock = computed(() => {
  if (!todayPrayers.value || !session.user) return ''
  return formatPrayerClock(todayPrayers.value.maghrib, session.user.tz)
})

const countdownLabel = computed(() => {
  if (!todayPrayers.value) return ''
  const nowMs = now.value.getTime()
  const fajrMs = todayPrayers.value.fajr.getTime()
  const maghribMs = todayPrayers.value.maghrib.getTime()
  if (nowMs < fajrMs) {
    const { hours, minutes } = formatCountdown(fajrMs - nowMs)
    return t('ramadan.suhoorIn', { hours, minutes })
  }
  if (nowMs < maghribMs) {
    const { hours, minutes } = formatCountdown(maghribMs - nowMs)
    return t('ramadan.iftarIn', { hours, minutes })
  }
  return t('ramadan.iftarPassed')
})

const heroHeading = computed(() => {
  if (!data.value) return t('ramadan.title')
  if (data.value.isRamadan) return t('ramadan.dayOf30', { day: data.value.day })
  if (data.value.day === 0) return t('ramadan.preRamadan')
  return t('ramadan.postRamadan', { year: data.value.hijriYear })
})

const todayLessonId = computed(() => {
  if (!data.value || data.value.day < 1 || data.value.day > 30) return null
  return `e09_d${String(data.value.day).padStart(2, '0')}`
})

const todayLessonTitle = computed(() => {
  if (!todayLessonId.value) return ''
  return learn.lessonTitles[todayLessonId.value] ?? todayLessonId.value
})

const fastedCount = computed(
  () => data.value?.days.filter((d) => d.status === 'fasted').length ?? 0,
)
const qiyamCount = computed(() => data.value?.days.filter((d) => d.qiyam).length ?? 0)
const lastTenDays = computed(() => data.value?.days.slice(20, 30) ?? [])
const khatmTargets = [27, 29, 30]
const oddNights = new Set([21, 23, 25, 27, 29])

function canLogDay(day: number): boolean {
  return data.value ? day <= data.value.maxLogDay : false
}

function openDayModal(entry: RamadanDayEntry): void {
  if (!canLogDay(entry.day)) return
  selectedDay.value = { ...entry }
}

async function updateDayEntry(
  dayNum: number,
  patch: { status?: FastingStatus | null; qiyam?: boolean },
): Promise<void> {
  if (!data.value || savingDay.value || !session.online) return
  savingDay.value = true
  try {
    const res = await apiRequest<{
      day: RamadanDayEntry
      qada: { owed: number; done: number }
    }>(`/ramadan/day/${dayNum}`, {
      method: 'PUT',
      body: patch,
    })
    const idx = data.value.days.findIndex((d) => d.day === dayNum)
    if (idx >= 0) {
      data.value.days[idx] = res.day
    }
    data.value.qada = res.qada
    if (selectedDay.value?.day === dayNum) {
      selectedDay.value = { ...res.day }
    }
  } finally {
    savingDay.value = false
  }
}

async function setDayStatus(status: FastingStatus | null): Promise<void> {
  if (!selectedDay.value) return
  await updateDayEntry(selectedDay.value.day, { status })
}

async function setDayQiyam(qiyam: boolean): Promise<void> {
  if (!selectedDay.value) return
  await updateDayEntry(selectedDay.value.day, { qiyam })
}

async function saveKhatm(patch: { pagesRead?: number; targetDay?: number }): Promise<void> {
  if (!data.value || savingKhatm.value || !session.online) return
  savingKhatm.value = true
  try {
    const res = await apiRequest<{ khatm: RamadanHubResponse['khatm'] }>('/ramadan/khatm', {
      method: 'PUT',
      body: patch,
    })
    data.value.khatm = res.khatm
    pagesInput.value = res.khatm.pagesRead
  } finally {
    savingKhatm.value = false
  }
}

async function bumpPages(delta: number): Promise<void> {
  if (!data.value) return
  const next = Math.max(0, Math.min(TOTAL_MUSHAF_PAGES, data.value.khatm.pagesRead + delta))
  await saveKhatm({ pagesRead: next })
}

async function submitPagesInput(): Promise<void> {
  const clamped = Math.max(
    0,
    Math.min(TOTAL_MUSHAF_PAGES, Math.round(Number(pagesInput.value) || 0)),
  )
  await saveKhatm({ pagesRead: clamped })
}

function openTodayReading(): void {
  const read = data.value?.khatm.pagesRead ?? 0
  const nextPage = Math.min(TOTAL_MUSHAF_PAGES, read + 1)
  const target = khatmPageToTarget(nextPage)
  void router.push(`/quran/${target.surah}?ayah=${target.ayah}`)
}

function dayTileClasses(entry: RamadanDayEntry): string {
  if (!canLogDay(entry.day)) {
    return 'border-[var(--hairline)] bg-[var(--bg)] text-[var(--muted)] opacity-55'
  }
  if (entry.status === 'fasted') {
    return 'border-[var(--accent)] bg-[var(--accent)]/15 text-[var(--accent)]'
  }
  if (entry.status === 'excused') {
    return 'border-[var(--gold)] bg-[var(--gold)]/15 text-[var(--text)]'
  }
  if (entry.status === 'missed') {
    return 'border-[var(--danger)]/50 bg-[var(--danger)]/10 text-[var(--danger)]'
  }
  return 'border-[var(--hairline)] bg-[var(--surface)] text-[var(--text)]'
}
</script>

<template>
  <div class="space-y-4">
    <div v-if="loading" class="space-y-4">
      <Skeleton class="h-40 w-full rounded-[20px]" />
      <Skeleton class="h-52 w-full rounded-[20px]" />
      <Skeleton class="h-44 w-full rounded-[20px]" />
    </div>

    <Card v-else-if="loadError" class="space-y-3">
      <p class="text-sm text-[var(--muted)]">{{ t('ramadan.loadError') }}</p>
      <Button size="sm" @click="fetchHub">{{ t('ramadan.retry') }}</Button>
    </Card>

    <template v-else-if="data">
      <!-- 1. Hero -->
      <Card class="lattice-bg border-none bg-[var(--night)] text-white space-y-4">
        <div class="flex items-start justify-between gap-3">
          <div>
            <div class="flex items-center gap-2 text-emerald-200">
              <IconMoon class="h-4 w-4" />
              <span class="text-xs font-semibold uppercase tracking-wide">{{
                t('ramadan.title')
              }}</span>
            </div>
            <h1 class="mt-1 text-[22px] font-bold tracking-tight">{{ heroHeading }}</h1>
          </div>
          <span
            v-if="countdownLabel"
            class="rounded-full bg-white/15 px-3 py-1 text-xs font-semibold text-white tabular-nums"
          >
            {{ countdownLabel }}
          </span>
        </div>

        <div v-if="hasLocation && todayPrayers" class="grid grid-cols-2 gap-3 pt-1">
          <div class="rounded-[14px] bg-white/10 px-3 py-2.5">
            <p class="text-[11px] text-emerald-100/80">{{ t('ramadan.suhoorEnds') }}</p>
            <p dir="ltr" class="mt-0.5 text-lg font-bold tabular-nums">{{ suhoorClock }}</p>
          </div>
          <div class="rounded-[14px] bg-white/10 px-3 py-2.5">
            <p class="text-[11px] text-emerald-100/80">{{ t('ramadan.iftarTime') }}</p>
            <p dir="ltr" class="mt-0.5 text-lg font-bold tabular-nums">{{ iftarClock }}</p>
          </div>
        </div>

        <button
          v-else
          type="button"
          class="flex min-h-[44px] w-full items-center justify-between gap-2 rounded-[14px] bg-white/10 px-3 py-2 text-start text-xs font-medium text-emerald-100 hover:bg-white/15"
          @click="locationOpen = true"
        >
          <span class="flex items-center gap-2">
            <IconMapPin class="h-4 w-4 shrink-0" />
            <span>{{ t('ramadan.setLocationTimes') }}</span>
          </span>
        </button>
      </Card>

      <!-- 2. Today's Ramadan lesson -->
      <Card v-if="todayLessonId" class="flex items-center justify-between gap-3">
        <div class="min-w-0">
          <p class="text-xs font-semibold uppercase tracking-wide text-[var(--accent)]">
            {{ t('ramadan.todayLesson') }}
          </p>
          <p class="mt-0.5 truncate text-base font-bold text-[var(--text)]">
            {{ todayLessonTitle }}
          </p>
        </div>
        <Button size="sm" @click="router.push(`/learn/lesson/${todayLessonId}`)">
          <IconPlay class="h-4 w-4" />
          <span>{{ t('learn.start') }}</span>
        </Button>
      </Card>

      <!-- 3. Fasting log -->
      <Card class="space-y-3">
        <div class="flex items-center justify-between gap-2">
          <h2 class="text-base font-bold">{{ t('ramadan.fastingLogTitle') }}</h2>
          <span class="text-xs font-medium text-[var(--muted)] tabular-nums">
            {{ t('ramadan.fastingSummary', { fasted: fastedCount, qiyam: qiyamCount }) }}
          </span>
        </div>

        <div class="grid grid-cols-5 gap-2 min-[410px]:grid-cols-6">
          <button
            v-for="entry in data.days"
            :key="entry.day"
            type="button"
            :disabled="!canLogDay(entry.day)"
            class="relative flex min-h-[54px] flex-col items-center justify-center rounded-[12px] border py-1.5 text-xs font-bold tabular-nums transition-colors"
            :class="dayTileClasses(entry)"
            @click="openDayModal(entry)"
          >
            <span>{{ entry.day }}</span>
            <IconLock v-if="!canLogDay(entry.day)" class="mt-0.5 h-3 w-3 opacity-70" />
            <IconCheck v-else-if="entry.status === 'fasted'" class="mt-0.5 h-3 w-3" />
            <span
              v-if="entry.qiyam"
              aria-hidden="true"
              class="absolute end-1 top-1 h-1.5 w-1.5 rounded-full bg-[var(--gold)]"
            />
          </button>
        </div>

        <div class="flex flex-wrap gap-3 pt-1 text-[11px] text-[var(--muted)]">
          <span class="flex items-center gap-1.5">
            <span class="inline-block h-2.5 w-2.5 rounded-full bg-[var(--accent)]" />
            {{ t('ramadan.fastingStatuses.fasted') }}
          </span>
          <span class="flex items-center gap-1.5">
            <span class="inline-block h-2.5 w-2.5 rounded-full bg-[var(--gold)]" />
            {{ t('ramadan.fastingStatuses.excused') }}
          </span>
          <span class="flex items-center gap-1.5">
            <span class="inline-block h-2.5 w-2.5 rounded-full bg-[var(--danger)]" />
            {{ t('ramadan.fastingStatuses.missed') }}
          </span>
        </div>
      </Card>

      <QadaCard
        v-if="data.qada.owed > 0 || data.qada.done > 0"
        :initial="data.qada"
        @updated="(q) => (data!.qada = q)"
      />

      <!-- 4. Khatm planner -->
      <Card class="space-y-4">
        <div class="flex items-center justify-between gap-2">
          <div>
            <h2 class="text-base font-bold">{{ t('ramadan.khatmTitle') }}</h2>
            <p class="mt-0.5 text-xs text-[var(--muted)] tabular-nums">
              {{
                t('ramadan.khatmPace', {
                  perDay: data.khatm.pagesPerDay,
                  today: data.khatm.pagesToday,
                })
              }}
            </p>
          </div>
          <Badge v-if="data.khatm.pagesRead >= TOTAL_MUSHAF_PAGES" tone="accent">
            {{ t('ramadan.khatmDone') }}
          </Badge>
          <Badge v-else-if="data.khatm.behindBy > 0" tone="flame">
            {{ t('ramadan.khatmBehind', { count: data.khatm.behindBy }) }}
          </Badge>
          <Badge v-else tone="accent">
            {{ t('ramadan.khatmOnTrack') }}
          </Badge>
        </div>

        <div class="space-y-1.5">
          <div class="flex items-center justify-between text-xs font-semibold tabular-nums">
            <span dir="ltr">
              {{
                t('ramadan.khatmProgress', {
                  read: data.khatm.pagesRead,
                  total: TOTAL_MUSHAF_PAGES,
                })
              }}
            </span>
          </div>
          <Progress
            :value="data.khatm.pagesRead"
            :max="TOTAL_MUSHAF_PAGES"
            :label="t('ramadan.khatmTitle')"
          />
        </div>

        <div class="space-y-2">
          <p class="text-xs font-medium text-[var(--muted)]">{{ t('ramadan.khatmTargetDay') }}</p>
          <div class="grid grid-cols-3 gap-2">
            <button
              v-for="target in khatmTargets"
              :key="target"
              type="button"
              :disabled="!session.online || savingKhatm"
              class="min-h-[44px] rounded-[12px] border text-xs font-semibold tabular-nums transition-colors"
              :class="
                data.khatm.targetDay === target
                  ? 'border-[var(--accent)] bg-[var(--accent)]/12 text-[var(--accent)]'
                  : 'border-[var(--hairline)] bg-[var(--bg)] text-[var(--text)]'
              "
              @click="saveKhatm({ targetDay: target })"
            >
              {{ t('ramadan.dayLabel', { day: target }) }}
            </button>
          </div>
        </div>

        <div class="flex flex-wrap items-center gap-2">
          <button
            v-for="inc in [1, 4, 10, 20]"
            :key="inc"
            type="button"
            :disabled="!session.online || savingKhatm"
            class="min-h-[44px] min-w-[44px] rounded-[12px] border border-[var(--hairline)] bg-[var(--bg)] px-3 text-xs font-bold tabular-nums text-[var(--text)] hover:bg-[var(--surface)]"
            @click="bumpPages(inc)"
          >
            <span dir="ltr">+{{ inc }}</span>
          </button>

          <form class="ms-auto flex items-center gap-2" @submit.prevent="submitPagesInput">
            <input
              v-model.number="pagesInput"
              type="number"
              inputmode="numeric"
              enterkeyhint="done"
              min="0"
              :max="TOTAL_MUSHAF_PAGES"
              :aria-label="t('ramadan.khatmSetPages')"
              class="min-h-[44px] w-24 rounded-[12px] border border-[var(--hairline)] bg-[var(--bg)] px-3 text-base font-semibold tabular-nums text-[var(--text)]"
            />
            <Button
              type="submit"
              size="sm"
              variant="secondary"
              :disabled="!session.online || savingKhatm"
            >
              {{ t('ramadan.khatmSavePages') }}
            </Button>
          </form>
        </div>

        <Button variant="secondary" class="w-full" @click="openTodayReading">
          {{ t('ramadan.khatmReadToday') }}
        </Button>
      </Card>

      <!-- 5. Last ten nights & Qiyam -->
      <Card class="space-y-3">
        <div>
          <h2 class="text-base font-bold">{{ t('ramadan.lastTenTitle') }}</h2>
          <p class="mt-0.5 text-xs text-[var(--muted)]">{{ t('ramadan.lastTenSubtitle') }}</p>
        </div>

        <div class="divide-y divide-[var(--hairline)]">
          <div
            v-for="night in lastTenDays"
            :key="night.day"
            class="flex min-h-[48px] items-center justify-between gap-3 py-2"
          >
            <div class="flex items-center gap-2">
              <span class="text-sm font-semibold tabular-nums">
                {{ t('ramadan.nightLabel', { day: night.day }) }}
              </span>
              <Badge v-if="oddNights.has(night.day)" tone="gold">
                <IconSparkle class="h-3.5 w-3.5" />
                <span>{{ t('ramadan.oddNightBadge') }}</span>
              </Badge>
            </div>
            <Switch
              v-if="canLogDay(night.day)"
              :model-value="night.qiyam"
              :disabled="!session.online || savingDay"
              :label="t('ramadan.qiyamLabel')"
              @update:model-value="(val) => updateDayEntry(night.day, { qiyam: val })"
            />
            <span v-else class="text-xs text-[var(--muted)]">
              {{ t('ramadan.lockedDayHint', { day: night.day }) }}
            </span>
          </div>
        </div>
      </Card>

      <!-- 6. Iftar Together entry -->
      <Card class="flex items-center justify-between gap-3">
        <div class="min-w-0">
          <div class="flex items-center gap-2">
            <h2 class="text-base font-bold">{{ t('ramadan.iftarTogetherTitle') }}</h2>
            <span
              v-if="session.unseenIftarUpdates > 0"
              aria-hidden="true"
              class="inline-block h-2 w-2 rounded-full bg-[var(--accent)]"
            />
          </div>
          <p class="mt-0.5 text-xs text-[var(--muted)]">{{ t('ramadan.iftarTogetherBody') }}</p>
        </div>
        <Button size="sm" variant="secondary" @click="router.push('/together?section=iftar')">
          {{ t('ramadan.iftarTogetherAction') }}
        </Button>
      </Card>
    </template>

    <!-- Day detail dialog -->
    <Dialog
      :open="selectedDay !== null"
      :title="selectedDay ? t('ramadan.dayLabel', { day: selectedDay.day }) : ''"
      @update:open="(val) => !val && (selectedDay = null)"
    >
      <div v-if="selectedDay" class="space-y-4">
        <div class="grid grid-cols-2 gap-2">
          <button
            v-for="st in ['fasted', 'excused', 'missed'] as const"
            :key="st"
            type="button"
            :disabled="savingDay || !session.online"
            class="min-h-[44px] rounded-[14px] border px-3 py-2 text-sm font-semibold transition-colors"
            :class="
              selectedDay.status === st
                ? 'border-[var(--accent)] bg-[var(--accent)]/12 text-[var(--accent)]'
                : 'border-[var(--hairline)] bg-[var(--bg)] text-[var(--text)]'
            "
            @click="setDayStatus(st)"
          >
            {{ t(`ramadan.fastingStatuses.${st}`) }}
          </button>
          <button
            type="button"
            :disabled="savingDay || !session.online"
            class="min-h-[44px] rounded-[14px] border border-[var(--hairline)] bg-[var(--bg)] px-3 py-2 text-sm font-semibold text-[var(--muted)]"
            @click="setDayStatus(null)"
          >
            {{ t('ramadan.fastingStatuses.clear') }}
          </button>
        </div>

        <div class="flex items-center justify-between gap-3 border-t border-[var(--hairline)] pt-3">
          <span class="text-sm font-medium">{{ t('ramadan.qiyamLabel') }}</span>
          <Switch
            :model-value="selectedDay.qiyam"
            :disabled="savingDay || !session.online"
            :label="t('ramadan.qiyamLabel')"
            @update:model-value="setDayQiyam"
          />
        </div>
      </div>
    </Dialog>

    <LocationPickerModal v-model:open="locationOpen" />
  </div>
</template>
