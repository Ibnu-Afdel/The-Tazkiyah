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
import IconMoonStars from '~icons/ph/moon-stars'
import IconPlay from '~icons/ph/play'
import { recordedPrayers } from '@shared/checkin'
import { levelFromXp } from '@shared/levels'
import { HIJRI_MONTH_KEYS } from '@shared/calendar'
import { getSeasonalNotice, moonWatchMonth } from '@shared/specialDays'
import type { HifzPlanResponse } from '@shared/types'
import InstallButton from '@/components/InstallButton.vue'
import ReciteNowCard from '@/components/ReciteNowCard.vue'
import JourneyCard from '@/components/today/JourneyCard.vue'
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
const prayersLogged = computed(() => recordedPrayers(session.today?.checkinHabits ?? []).length)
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

const moonWatch = computed(() => {
  const h = session.dates?.hijri
  if (!h || h.isPreview) return null
  const month = moonWatchMonth(h.month, h.day)
  return month ? t(`hijriMonths.${HIJRI_MONTH_KEYS[month - 1]}`) : null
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
    <header class="space-y-1 pt-0.5">
      <div class="flex items-center justify-between gap-3">
        <p class="min-h-[16px] min-w-0 flex-1 text-xs font-medium text-[var(--muted)] tabular-nums">
          <span>{{ hijriLine }}</span>
          <span v-if="gregorianLine"> · {{ gregorianLine }}</span>
          <span v-if="ethiopianLine"> · {{ ethiopianLine }}</span>
        </p>
        <div class="flex shrink-0 items-center gap-1.5">
          <InstallButton />
          <Badge tone="flame" class="min-h-[44px] px-3 text-sm">
            <IconFlameFill v-if="todayMet" class="h-4 w-4" />
            <IconFlame v-else class="h-4 w-4" />
            <span class="font-bold">{{ session.stats?.streakCurrent ?? 0 }}</span>
          </Badge>
          <button
            type="button"
            :aria-label="t('settings.title')"
            class="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-[var(--hairline)] bg-[var(--surface)] text-[var(--muted)] hover:bg-[var(--surface-2)] hover:text-[var(--text)]"
            @click="router.push('/settings')"
          >
            <IconGear class="h-5 w-5" />
          </button>
        </div>
      </div>
      <h1 class="mt-0.5 text-[23px] leading-snug font-bold tracking-tight [overflow-wrap:anywhere]">
        <i18n-t keypath="today.greeting" tag="span">
          <template #name>
            <span dir="auto">{{ session.user?.displayName ?? '' }}</span>
          </template>
        </i18n-t>
      </h1>
    </header>

    <!-- 2. Today card: growth ring, level bar, Check-in row, Next lesson row -->
    <Card padding="none" class="lattice-bg overflow-hidden">
      <div class="flex items-center gap-4 p-4">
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
          <div class="flex flex-wrap items-center justify-between gap-1.5">
            <span class="text-sm font-bold text-[var(--text)] tabular-nums">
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
          <p class="text-[11px] leading-snug text-[var(--muted)]">{{ t('today.hijriNote') }}</p>
        </div>
      </div>

      <div
        class="divide-y divide-[var(--hairline)] border-t border-[var(--hairline)] bg-[var(--surface)]/80"
      >
        <!-- Check-in row -->
        <button
          type="button"
          :disabled="!session.online"
          class="press-row flex min-h-[60px] w-full items-center justify-between gap-3 px-4 py-3 text-start disabled:opacity-80"
          @click="checkinOpen = true"
        >
          <div class="flex min-w-0 items-center gap-3">
            <div
              class="flex h-10 w-10 shrink-0 items-center justify-center rounded-[12px]"
              :class="
                session.today?.checkinDone
                  ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                  : 'bg-[var(--surface-2)] text-[var(--muted)]'
              "
            >
              <IconCheckCircle v-if="session.today?.checkinDone" class="h-5 w-5" />
              <IconCircle v-else class="h-5 w-5" />
            </div>
            <div class="min-w-0">
              <p class="text-sm font-semibold text-[var(--text)]">{{ t('today.checkinTitle') }}</p>
              <p class="truncate text-xs text-[var(--muted)]">
                {{
                  session.today?.checkinDone
                    ? t('today.checkinDone')
                    : prayersLogged > 0
                      ? t('today.checkinPrayersLeft', { n: 5 - prayersLogged })
                      : t('today.checkinTodo')
                }}
              </p>
            </div>
          </div>
          <Badge v-if="session.today?.checkinDone" tone="accent">
            {{ t('today.checkinDoneBadge') }}
          </Badge>
          <span
            v-else
            class="shrink-0 rounded-full bg-[var(--accent-soft)] px-3 py-1 text-xs font-semibold text-[var(--accent)] tabular-nums"
          >
            {{ prayersLogged > 0 ? `${prayersLogged}/5` : t('today.checkinAction') }}
          </span>
        </button>

        <!-- Next lesson row -->
        <button
          type="button"
          class="press-row flex min-h-[60px] w-full items-center justify-between gap-3 px-4 py-3 text-start"
          @click="
            nextLesson ? router.push(`/learn/lesson/${nextLesson.id}`) : router.push('/learn')
          "
        >
          <div class="flex min-w-0 items-center gap-3">
            <div
              class="flex h-10 w-10 shrink-0 items-center justify-center rounded-[12px] bg-[var(--accent-soft)] text-[var(--accent)]"
            >
              <IconPlay v-if="nextLesson" class="h-5 w-5" />
              <IconCheckCircle v-else class="h-5 w-5" />
            </div>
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

    <JourneyCard />

    <ReciteNowCard />

    <!-- Continue reading Quran card -->
    <button
      v-if="lastRead"
      type="button"
      class="block w-full text-start"
      @click="router.push(`/quran/${lastRead.surah}?ayah=${lastRead.ayah}`)"
    >
      <Card class="flex items-center justify-between gap-3 hover:border-[var(--accent)]/40">
        <div class="flex min-w-0 items-center gap-3">
          <div
            class="flex h-10 w-10 shrink-0 items-center justify-center rounded-[12px] bg-[var(--accent-soft)] text-[var(--accent)]"
          >
            <IconBookBookmark class="h-5 w-5" />
          </div>
          <div class="min-w-0">
            <p class="text-[11px] font-semibold uppercase tracking-wide text-[var(--accent)]">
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
          <p
            v-if="seasonalNotice.daysRemaining"
            class="mt-2 inline-flex rounded-full bg-white/10 px-2.5 py-1 text-xs font-semibold text-emerald-100"
          >
            {{ t('today.eidFitrCountdown', { count: seasonalNotice.daysRemaining }) }}
          </p>
        </div>
        <Button size="sm" class="bg-white text-[var(--night)]" @click="router.push('/ramadan')">
          {{ t('today.openRamadanHub') }}
        </Button>
      </div>

      <div v-else class="space-y-3">
        <div class="flex items-center gap-2 text-emerald-200">
          <IconMoon class="h-4 w-4" />
          <span class="text-xs font-semibold uppercase tracking-wide">{{
            seasonalNotice.kind === 'ramadan_countdown'
              ? t('today.countdownLabelRamadan')
              : t('today.countdownLabelEidAdha')
          }}</span>
        </div>
        <div class="flex items-baseline gap-2">
          <span class="text-[40px] leading-none font-bold tabular-nums">{{
            seasonalNotice.daysRemaining
          }}</span>
          <span class="text-sm text-emerald-100/80">{{ t('today.daysLeft') }}</span>
        </div>
        <div
          v-if="seasonalNotice.window"
          class="h-1.5 overflow-hidden rounded-full bg-white/15"
          role="presentation"
        >
          <div
            class="h-full rounded-full bg-emerald-300 transition-[width] duration-500"
            :style="{
              width: `${Math.min(100, Math.max(4, (1 - (seasonalNotice.daysRemaining ?? 0) / seasonalNotice.window) * 100))}%`,
            }"
          />
        </div>
        <p class="text-[11px] text-emerald-100/70">{{ t('today.countdownNote') }}</p>
      </div>
    </Card>

    <!-- Moon watch: the night a season's month may begin -->
    <Card v-if="moonWatch" class="flex items-start gap-3 border-[var(--gold)]/35">
      <span
        class="flex h-10 w-10 shrink-0 items-center justify-center rounded-[12px] bg-[var(--gold)]/15 text-[var(--gold)]"
      >
        <IconMoonStars class="h-5 w-5" />
      </span>
      <div class="min-w-0 flex-1 space-y-2">
        <p class="text-sm font-bold text-[var(--text)]">{{ t('today.moonWatchTitle') }}</p>
        <p class="text-xs leading-relaxed text-[var(--muted)]">
          {{ t('today.moonWatchBody', { month: moonWatch }) }}
        </p>
        <Button size="sm" variant="secondary" @click="router.push('/settings')">
          {{ t('today.moonWatchAction') }}
        </Button>
      </div>
    </Card>

    <!-- Demo mode prompt for Ramadan preview (only outside Ramadan when preview is off) -->
    <Card
      v-if="showDemoPreviewCard"
      class="border-[var(--accent)]/30 bg-[var(--accent-soft)]/60 space-y-3"
    >
      <div class="flex items-start gap-3">
        <div
          class="flex h-9 w-9 shrink-0 items-center justify-center rounded-[12px] bg-[var(--accent)]/15 text-[var(--accent)]"
        >
          <IconMoon class="h-4.5 w-4.5" />
        </div>
        <div class="min-w-0 flex-1">
          <p class="text-xs font-bold uppercase tracking-wide text-[var(--accent)]">
            {{ t('today.demoPreviewTitle') }}
          </p>
          <p class="mt-0.5 text-xs leading-relaxed text-[var(--muted)]">
            {{ t('today.demoPreviewBody') }}
          </p>
        </div>
      </div>
      <Button
        block
        size="sm"
        variant="secondary"
        :disabled="!session.online"
        @click="enableRamadanPreview"
      >
        {{ t('today.demoPreviewButton') }}
      </Button>
    </Card>

    <!-- 4. Prayer times row -->
    <PrayerStrip />

    <!-- 5. Streak card -->
    <StreakCard />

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
        class="flex items-center justify-between gap-3 border-[var(--accent)]/35 bg-[var(--accent-soft)]/50"
      >
        <div class="flex min-w-0 items-center gap-3">
          <div
            class="flex h-10 w-10 shrink-0 items-center justify-center rounded-[12px] bg-[var(--accent)]/15 text-[var(--accent)]"
          >
            <IconBookBookmark class="h-5 w-5" />
          </div>
          <div class="min-w-0">
            <p class="text-[11px] font-semibold uppercase tracking-wide text-[var(--accent)]">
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

    <CheckinSheet v-model:open="checkinOpen" />
  </div>
</template>
