<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'
import IconArrowsClockwise from '~icons/ph/arrows-clockwise'
import IconCaretDown from '~icons/ph/caret-down'
import IconCheck from '~icons/ph/check'
import IconMoonStars from '~icons/ph/moon-stars'
import IconPlay from '~icons/ph/play'
import IconSparkle from '~icons/ph/sparkle'
import ChapterCard from '@/components/learn/ChapterCard.vue'
import Badge from '@/components/ui/Badge.vue'
import Button from '@/components/ui/Button.vue'
import Card from '@/components/ui/Card.vue'
import Skeleton from '@/components/ui/Skeleton.vue'
import { useLearnStore } from '@/stores/learn'
import { useSessionStore } from '@/stores/session'

const { t } = useI18n()
const router = useRouter()
const session = useSessionStore()
const learn = useLearnStore()

const showOtherMonths = ref(false)
const showCatchUp = ref(false)

onMounted(() => {
  void learn.loadLearnData()
})

watch(
  () => [session.user?.lang, session.settings?.ramadanPreviewDay, session.settings?.hijriAdjust],
  () => {
    void learn.loadLearnData(true)
  },
)

const eventTitle = computed(() => {
  const ev = learn.schedule?.eventCard
  if (!ev) return ''
  return learn.lessonTitles[ev.lessonId] ?? ev.lessonId
})

const eventLabel = computed(() => {
  const ev = learn.schedule?.eventCard
  if (!ev) return ''
  if (ev.kind === 'season') return t('learn.eventSeason')
  if (ev.kind === 'white_days') return t('learn.eventWhiteDays')
  return t('learn.eventSurprise')
})
</script>

<template>
  <div class="space-y-5">
    <header class="pt-0.5">
      <h1 class="text-[24px] leading-tight font-bold tracking-tight text-[var(--text)]">
        {{ t('learn.title') }}
      </h1>
    </header>

    <div v-if="learn.loading && !learn.schedule" class="space-y-3">
      <Skeleton class="h-32 w-full rounded-[20px]" />
      <Skeleton class="h-52 w-full rounded-[20px]" />
    </div>

    <Card v-else-if="learn.error && !learn.schedule" class="space-y-3">
      <p class="text-sm text-[var(--muted)]">{{ t('learn.loadError') }}</p>
      <Button size="sm" @click="learn.loadLearnData(true)">{{ t('app.retry') }}</Button>
    </Card>

    <template v-else-if="learn.schedule">
      <!-- Event card -->
      <Card
        v-if="learn.schedule.eventCard"
        class="lattice-bg space-y-3.5 border-[var(--accent)]/35"
      >
        <div class="space-y-2">
          <Badge tone="accent">
            <IconMoonStars v-if="learn.schedule.eventCard.kind === 'season'" class="h-3.5 w-3.5" />
            <IconSparkle v-else class="h-3.5 w-3.5" />
            <span>{{ eventLabel }}</span>
          </Badge>
          <h2 class="text-lg leading-snug font-bold text-[var(--text)] [overflow-wrap:anywhere]">
            {{ eventTitle }}
          </h2>
        </div>

        <Button
          block
          size="md"
          :variant="learn.schedule.eventCard.done ? 'secondary' : 'primary'"
          @click="router.push(`/learn/lesson/${learn.schedule.eventCard.lessonId}`)"
        >
          <IconCheck v-if="learn.schedule.eventCard.done" class="h-4 w-4 shrink-0" />
          <IconPlay v-else class="h-4 w-4 shrink-0" />
          <span>{{ learn.schedule.eventCard.done ? t('learn.replay') : t('learn.start') }}</span>
        </Button>

        <div
          v-if="
            learn.schedule.eventCard.kind === 'season' &&
            learn.schedule.eventCard.catchUpLessonIds.length > 0
          "
          class="border-t border-[var(--hairline)] pt-2"
        >
          <button
            type="button"
            class="press-row flex min-h-[44px] w-full items-center justify-between gap-2 rounded-[10px] px-1 text-sm font-semibold text-[var(--accent)]"
            @click="showCatchUp = !showCatchUp"
          >
            <span class="text-start">
              {{ t('learn.catchUp', { count: learn.schedule.eventCard.catchUpLessonIds.length }) }}
            </span>
            <IconCaretDown
              class="h-4 w-4 shrink-0 transition-transform duration-200 ease-[var(--ease-out)]"
              :class="showCatchUp && 'rotate-180'"
            />
          </button>

          <div v-if="showCatchUp" class="taz-pop mt-1.5 space-y-1.5">
            <button
              v-for="cid in learn.schedule.eventCard.catchUpLessonIds"
              :key="cid"
              type="button"
              class="press-row flex min-h-[46px] w-full items-center justify-between gap-3 rounded-[12px] border border-[var(--hairline)] bg-[var(--bg)] px-3 py-2 text-start text-sm font-medium"
              @click="router.push(`/learn/lesson/${cid}`)"
            >
              <span class="min-w-0 flex-1 truncate text-[var(--text)]">
                {{ learn.lessonTitles[cid] ?? cid }}
              </span>
              <span
                class="shrink-0 rounded-full bg-[var(--accent-soft)] px-2.5 py-0.5 text-xs font-semibold text-[var(--accent)]"
              >
                {{ t('learn.start') }}
              </span>
            </button>
          </div>
        </div>
      </Card>

      <!-- This month -->
      <section v-if="learn.schedule.thisMonth.length > 0" class="space-y-3">
        <h2 class="px-1 text-xs font-bold uppercase tracking-wider text-[var(--muted)]">
          {{ t('learn.thisMonth') }}
        </h2>
        <ChapterCard
          v-for="view in learn.schedule.thisMonth"
          :key="view.chapter.id"
          :view="view"
          :lesson-titles="learn.lessonTitles"
        />
      </section>

      <!-- Quick Review slim row -->
      <Card v-if="learn.schedule.showQuickReview" padding="none" class="overflow-hidden">
        <button
          type="button"
          class="press-row flex min-h-[64px] w-full items-center justify-between gap-3 px-4 py-3.5 text-start"
          @click="router.push('/learn/review')"
        >
          <div class="flex min-w-0 flex-1 items-center gap-3">
            <span
              class="flex h-10 w-10 shrink-0 items-center justify-center rounded-[12px] bg-[var(--accent-soft)] text-[var(--accent)]"
            >
              <IconArrowsClockwise class="h-5 w-5" />
            </span>
            <div class="min-w-0 flex-1">
              <p class="text-sm font-bold text-[var(--text)]">{{ t('learn.quickReviewTitle') }}</p>
              <p class="mt-0.5 text-xs leading-snug text-[var(--muted)]">
                {{ t('learn.quickReviewSubtitle') }}
              </p>
            </div>
          </div>
          <span
            class="shrink-0 rounded-[999px] bg-[var(--accent)] px-3.5 py-1.5 text-xs font-semibold text-[var(--accent-fg)]"
          >
            {{ t('learn.quickReviewAction') }}
          </span>
        </button>
      </Card>

      <!-- Next month -->
      <section v-if="learn.schedule.nextMonth.length > 0" class="space-y-3">
        <h2 class="px-1 text-xs font-bold uppercase tracking-wider text-[var(--muted)]">
          {{ t('learn.nextMonth') }}
        </h2>
        <ChapterCard
          v-for="view in learn.schedule.nextMonth"
          :key="view.chapter.id"
          :view="view"
          :lesson-titles="learn.lessonTitles"
        />
      </section>

      <!-- Other months -->
      <section v-if="learn.schedule.otherMonths.length > 0" class="space-y-3">
        <button
          type="button"
          class="press-row flex min-h-[48px] w-full items-center justify-between gap-3 rounded-[16px] border border-[var(--hairline)] bg-[var(--surface)] px-4 py-3 text-start text-sm font-semibold text-[var(--text)]"
          @click="showOtherMonths = !showOtherMonths"
        >
          <span class="min-w-0 flex-1">
            {{
              showOtherMonths
                ? t('learn.hideOtherMonths')
                : t('learn.showOtherMonths', { count: learn.schedule.otherMonths.length })
            }}
          </span>
          <IconCaretDown
            class="h-4 w-4 shrink-0 text-[var(--muted)] transition-transform duration-200 ease-[var(--ease-out)]"
            :class="showOtherMonths && 'rotate-180'"
          />
        </button>

        <div v-if="showOtherMonths" class="taz-pop space-y-3">
          <ChapterCard
            v-for="view in learn.schedule.otherMonths"
            :key="view.chapter.id"
            :view="view"
            :lesson-titles="learn.lessonTitles"
          />
        </div>
      </section>
    </template>
  </div>
</template>
