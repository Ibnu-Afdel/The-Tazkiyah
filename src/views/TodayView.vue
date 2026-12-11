<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'
import IconBookBookmark from '~icons/ph/book-bookmark'
import IconCaretRight from '~icons/ph/caret-right'
import IconCheckCircle from '~icons/ph/check-circle'
import IconCircle from '~icons/ph/circle'
import IconFlame from '~icons/ph/flame'
import IconFlameFill from '~icons/ph/flame-fill'
import IconGear from '~icons/ph/gear'
import IconMoon from '~icons/ph/moon'
import IconPlay from '~icons/ph/play'
import { levelFromXp } from '@shared/levels'
import { getSeasonalNotice } from '@shared/specialDays'
import type { HifzPlanResponse } from '@shared/types'
import InstallCard from '@/components/InstallCard.vue'
import PrayerStrip from '@/components/prayer/PrayerStrip.vue'
import QadaCard from '@/components/ramadan/QadaCard.vue'
import CheckinSheet from '@/components/today/CheckinSheet.vue'
import GrowthRing from '@/components/today/GrowthRing.vue'
import SpecialDaysCard from '@/components/today/SpecialDaysCard.vue'
import StreakCard from '@/components/today/StreakCard.vue'
import Badge from '@/components/ui/Badge.vue'
import Button from '@/components/ui/Button.vue'
import Card from '@/components/ui/Card.vue'
import Progress from '@/components/ui/Progress.vue'
import { apiRequest } from '@/lib/api'
import { getLastReadPosition } from '@/lib/quranContent'
import { useLearnStore } from '@/stores/learn'
import { useSessionStore } from '@/stores/session'

const { t } = useI18n()
const router = useRouter()
const session = useSessionStore()
const learn = useLearnStore()

const checkinOpen = ref(false)
const lastRead = ref(getLastReadPosition())
const DUE_HIFZ_KEY = 'tazkiyah_due_hifz'
const dueHifzCount = ref(
  typeof localStorage !== 'undefined' ? Number(localStorage.getItem(DUE_HIFZ_KEY) ?? '0') || 0 : 0,
)

async function loadDueHifz(): Promise<void> {
  if (!session.isAuthenticated || !session.online) return
  try {
    const res = await apiRequest<HifzPlanResponse>('/hifz')
    dueHifzCount.value = res.dueCount
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(DUE_HIFZ_KEY, String(res.dueCount))
    }
  } catch {
    // Non-critical summary card
  }
}

onMounted(() => {
  lastRead.value = getLastReadPosition()
  if (!learn.schedule) {
    void learn.loadLearnData()
  }
  void loadDueHifz()
})

const hijriLine = computed(() => {
  const h = session.dates?.hijri
  if (!h) return ''
  return `${h.day} ${t(`hijriMonths.${h.monthKey}`)} ${h.year}`
})

const ethiopianLine = computed(() => {
  const e = session.dates?.ethiopian
  if (!e || (!session.settings?.showEthiopian && session.user?.lang !== 'am')) return ''
  return `${e.day} ${t(`ethiopianMonths.${e.monthKey}`)} ${e.year}`
})

const gregorianLine = computed(() => session.dates?.localDate ?? '')

const levelInfo = computed(() => levelFromXp(session.stats?.xpTotal ?? 0))
const todayMet = computed(() => session.today?.status === 'met')

const nextLesson = computed(() => {
  const sched = learn.schedule
  if (!sched) return null
  if (sched.eventCard && !sched.eventCard.done) {
    const id = sched.eventCard.lessonId
    return { id, title: learn.lessonTitles[id] ?? id }
  }
  for (const ch of sched.thisMonth) {
    for (const id of ch.chapter.lessonIds) {
      if (ch.lessonStates[id] === 'next') {
        return { id, title: learn.lessonTitles[id] ?? id }
      }
    }
  }
  return null
})

const seasonalNotice = computed(() => {
  const h = session.dates?.hijri
  if (!h) return null
  return getSeasonalNotice(h.month, h.day)
})

const showDemoPreviewCard = computed(
  () =>
    session.flags.demo &&
    session.settings != null &&
    session.settings.ramadanPreviewDay == null &&
    session.dates?.hijri.month !== 9,
)

async function enableRamadanPreview(): Promise<void> {
  await session.updateSettings({ ramadan_preview_day: 5 })
}
</script>

<template>
  <div class="space-y-4">
    <!-- 1. Header -->
    <header class="flex items-center justify-between gap-3">
      <div class="min-w-0 flex-1">
        <h1 class="text-[22px] leading-tight font-bold tracking-tight [overflow-wrap:anywhere]">
          <i18n-t keypath="today.greeting" tag="span">
            <template #name>
              <span dir="auto">{{ session.user?.displayName ?? '' }}</span>
            </template>
          </i18n-t>
        </h1>
        <p class="mt-0.5 min-h-[17px] text-xs font-medium text-[var(--muted)] tabular-nums">
          <span>{{ hijriLine }}</span>
          <span v-if="gregorianLine"> · {{ gregorianLine }}</span>
          <span v-if="ethiopianLine"> · {{ ethiopianLine }}</span>
        </p>
      </div>
      <div class="flex shrink-0 items-center gap-2">
        <Badge tone="flame" class="h-11 px-3 text-sm">
          <IconFlameFill v-if="todayMet" class="h-4.5 w-4.5" />
          <IconFlame v-else class="h-4.5 w-4.5" />
          <span class="font-bold">{{ session.stats?.streakCurrent ?? 0 }}</span>
        </Badge>
        <button
          type="button"
          :aria-label="t('nav.settings')"
          class="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-[var(--hairline)] bg-[var(--surface)] text-[var(--muted)]"
          @click="router.push('/settings')"
        >
          <IconGear class="h-5 w-5" />
        </button>
      </div>
    </header>

    <!-- 2. Today card: growth ring, level bar, Check-in row, Next lesson row -->
    <Card class="lattice-bg space-y-4">
      <div class="flex items-center gap-4">
        <GrowthRing
          :xp="session.today?.xp ?? 0"
          :goal="session.today?.goal ?? 30"
          :label="
            t('today.dailyGoal', {
              xp: session.today?.xp ?? 0,
              goal: session.today?.goal ?? 30,
            })
          "
        />
        <div class="min-w-0 flex-1 space-y-2">
          <div class="flex items-center justify-between gap-2">
            <span class="text-sm font-bold">
              {{
                t('today.dailyGoal', {
                  xp: session.today?.xp ?? 0,
                  goal: session.today?.goal ?? 30,
                })
              }}
            </span>
            <Badge tone="gold">{{ t('me.level', { level: levelInfo.level }) }}</Badge>
          </div>
          <Progress
            :value="levelInfo.xpIntoLevel"
            :max="Math.max(1, levelInfo.xpForNextLevel)"
            :label="t('me.level', { level: levelInfo.level })"
          />
          <p class="text-[11px] text-[var(--muted)]">{{ t('today.hijriNote') }}</p>
        </div>
      </div>

      <div class="divide-y divide-[var(--hairline)] border-t border-[var(--hairline)] pt-1">
        <!-- Check-in row -->
        <button
          type="button"
          :disabled="session.today?.checkinDone || !session.online"
          class="press-row flex min-h-[48px] w-full items-center justify-between gap-3 py-2 text-start disabled:opacity-80"
          @click="checkinOpen = true"
        >
          <div class="flex min-w-0 items-center gap-3">
            <IconCheckCircle
              v-if="session.today?.checkinDone"
              class="h-5 w-5 shrink-0 text-[var(--accent)]"
            />
            <IconCircle v-else class="h-5 w-5 shrink-0 text-[var(--muted)]" />
            <div class="min-w-0">
              <p class="text-sm font-semibold text-[var(--text)]">{{ t('today.checkinTitle') }}</p>
              <p class="truncate text-xs text-[var(--muted)]">
                {{ session.today?.checkinDone ? t('today.checkinDone') : t('today.checkinTodo') }}
              </p>
            </div>
          </div>
          <Badge v-if="session.today?.checkinDone" tone="accent">
            {{ t('today.checkinDoneBadge') }}
          </Badge>
          <span v-else class="shrink-0 text-xs font-semibold text-[var(--accent)]">
            {{ t('today.checkinAction') }}
          </span>
        </button>

        <!-- Next lesson row -->
        <button
          type="button"
          class="press-row flex min-h-[48px] w-full items-center justify-between gap-3 py-2 text-start"
          @click="
            nextLesson ? router.push(`/learn/lesson/${nextLesson.id}`) : router.push('/learn')
          "
        >
          <div class="flex min-w-0 items-center gap-3">
            <IconPlay v-if="nextLesson" class="h-5 w-5 shrink-0 text-[var(--accent)]" />
            <IconCheckCircle v-else class="h-5 w-5 shrink-0 text-[var(--accent)]" />
            <div class="min-w-0">
              <p class="text-sm font-semibold text-[var(--text)]">
                {{ t('today.nextLessonTitle') }}
              </p>
              <p class="truncate text-xs text-[var(--muted)]">
                {{ nextLesson ? nextLesson.title : t('today.nextLessonDone') }}
              </p>
            </div>
          </div>
          <IconCaretRight class="h-4 w-4 shrink-0 text-[var(--muted)] rtl:rotate-180" />
        </button>
      </div>
    </Card>

    <!-- Continue reading Quran card -->
    <button
      v-if="lastRead"
      type="button"
      class="block w-full text-start"
      @click="router.push(`/quran/${lastRead.surah}?ayah=${lastRead.ayah}`)"
    >
      <Card class="flex items-center justify-between gap-3">
        <div class="flex min-w-0 items-center gap-3">
          <IconBookBookmark class="h-5 w-5 shrink-0 text-[var(--accent)]" />
          <div class="min-w-0">
            <p class="text-xs font-semibold uppercase tracking-wide text-[var(--accent)]">
              {{ t('quran.continueReading') }}
            </p>
            <p class="truncate text-sm font-bold text-[var(--text)]">
              {{
                t('quran.continueSubtitle', {
                  surah: session.user?.lang === 'ar' ? lastRead.nameAr : lastRead.name,
                  ayah: lastRead.ayah,
                })
              }}
            </p>
          </div>
        </div>
        <IconCaretRight class="h-4 w-4 shrink-0 text-[var(--muted)] rtl:rotate-180" />
      </Card>
    </button>

    <!-- 3. Seasonal card -->
    <Card v-if="seasonalNotice" class="lattice-bg border-none bg-[var(--night)] text-white">
      <div v-if="seasonalNotice.kind === 'ramadan_hub'" class="space-y-3">
        <div class="flex items-center gap-2 text-emerald-200">
          <IconMoon class="h-4 w-4" />
          <span class="text-xs font-semibold uppercase tracking-wide">{{
            t('ramadan.title')
          }}</span>
        </div>
        <div>
          <h2 class="text-lg font-bold">
            {{ t('today.ramadanHubTitle', { day: seasonalNotice.ramadanDay }) }}
          </h2>
          <p class="mt-0.5 text-sm text-emerald-100/80">{{ t('today.ramadanHubSubtitle') }}</p>
        </div>
        <Button size="sm" class="bg-white text-[var(--night)]" @click="router.push('/ramadan')">
          {{ t('today.openRamadanHub') }}
        </Button>
      </div>

      <div v-else class="flex items-center justify-between gap-3">
        <div class="flex items-center gap-2.5">
          <IconMoon class="h-5 w-5 shrink-0 text-emerald-200" />
          <p class="text-base font-bold">
            {{
              seasonalNotice.kind === 'ramadan_countdown'
                ? t('today.ramadanCountdown', { count: seasonalNotice.daysRemaining })
                : t('today.eidAdhaCountdown', { count: seasonalNotice.daysRemaining })
            }}
          </p>
        </div>
      </div>
    </Card>

    <!-- Demo mode prompt for Ramadan preview (only outside Ramadan when preview is off) -->
    <Card
      v-if="showDemoPreviewCard"
      class="border-[var(--accent)]/35 bg-[var(--accent)]/8 space-y-2.5"
    >
      <div class="flex items-center justify-between gap-3">
        <div class="min-w-0">
          <p class="text-xs font-semibold uppercase tracking-wide text-[var(--accent)]">
            {{ t('today.demoPreviewTitle') }}
          </p>
          <p class="mt-1 text-xs text-[var(--muted)]">{{ t('today.demoPreviewBody') }}</p>
        </div>
      </div>
      <Button
        size="sm"
        variant="secondary"
        :disabled="!session.online"
        @click="enableRamadanPreview"
      >
        {{ t('today.demoPreviewButton') }}
      </Button>
    </Card>

    <!-- 4. Streak card -->
    <StreakCard />

    <!-- 5. Prayer times row -->
    <PrayerStrip />

    <!-- 6. Upcoming special days -->
    <SpecialDaysCard />

    <!-- Hifz review due card -->
    <button
      v-if="dueHifzCount > 0"
      type="button"
      class="block w-full text-start"
      @click="router.push('/quran?tab=plan')"
    >
      <Card
        class="flex items-center justify-between gap-3 border-[var(--accent)]/35 bg-[var(--accent)]/6"
      >
        <div class="flex min-w-0 items-center gap-3">
          <IconBookBookmark class="h-5 w-5 shrink-0 text-[var(--accent)]" />
          <div class="min-w-0">
            <p class="text-xs font-semibold uppercase tracking-wide text-[var(--accent)]">
              {{ t('quran.dueTodayTitle') }}
            </p>
            <p class="truncate text-sm font-bold text-[var(--text)]">
              {{ t('quran.dueCount', dueHifzCount) }}
            </p>
          </div>
        </div>
        <IconCaretRight class="h-4 w-4 shrink-0 text-[var(--muted)] rtl:rotate-180" />
      </Card>
    </button>

    <!-- Sha'ban reminder: make-up fasts -->
    <QadaCard v-if="session.dates?.hijri.month === 8" />

    <!-- 7. Install prompt (after 2nd visit) -->
    <InstallCard />

    <CheckinSheet v-model:open="checkinOpen" />
  </div>
</template>
