<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'
import IconCheck from '~icons/ph/check'
import IconCrown from '~icons/ph/crown'
import IconLock from '~icons/ph/lock'
import IconMoon from '~icons/ph/moon'
import IconPlay from '~icons/ph/play'
import { HIJRI_MONTH_KEYS } from '@shared/calendar'
import type { ChapterMeta } from '@shared/contentSchema'
import type { ChapterScheduleView } from '@shared/learnSchedule'
import Badge from '@/components/ui/Badge.vue'
import Card from '@/components/ui/Card.vue'
import Progress from '@/components/ui/Progress.vue'

interface Props {
  view: ChapterScheduleView<ChapterMeta>
  lessonTitles: Record<string, string>
}

const props = defineProps<Props>()
const { t } = useI18n()
const router = useRouter()

function opensInLabel(): string {
  if (!props.view.opensInMonth) return ''
  const key = HIJRI_MONTH_KEYS[props.view.opensInMonth - 1] ?? 'muharram'
  return t('learn.lockedMonth', { month: t(`hijriMonths.${key}`) })
}

function lessonStatusLabel(lessonId: string, idx: number): string {
  const state = props.view.lessonStates[lessonId]
  if (state === 'done') return t('learn.replay')
  if (state === 'next') return t('learn.start')
  if (state === 'locked') {
    if (props.view.locked) {
      return ''
    }
    const day = props.view.chapter.days?.[idx]
    return day ? t('learn.lockedDay', { day }) : ''
  }
  return ''
}

function openLesson(lessonId: string): void {
  const state = props.view.lessonStates[lessonId]
  if (state === 'locked') return
  void router.push(`/learn/lesson/${lessonId}`)
}

function openReview(): void {
  if (!props.view.reviewUnlocked) return
  void router.push(`/learn/chapter/${props.view.chapter.id}/review`)
}
</script>

<template>
  <Card class="space-y-4">
    <div class="space-y-2.5">
      <div class="flex flex-wrap items-start justify-between gap-2">
        <div class="min-w-0 flex-1">
          <h3 class="text-base leading-snug font-bold text-[var(--text)] [overflow-wrap:anywhere]">
            {{ props.view.chapter.title }}
          </h3>
          <p class="mt-0.5 text-xs leading-relaxed text-[var(--muted)]">
            {{ props.view.chapter.theme }}
          </p>
        </div>

        <Badge v-if="props.view.locked" tone="neutral" class="shrink-0">
          <IconLock class="h-3.5 w-3.5 shrink-0" />
          <span>{{ opensInLabel() }}</span>
        </Badge>
        <Badge v-else tone="accent" class="shrink-0">
          <span dir="ltr">
            {{
              t('learn.progressCount', {
                done: props.view.doneCount,
                total: props.view.totalCount,
              })
            }}
          </span>
        </Badge>
      </div>

      <Progress
        v-if="!props.view.locked"
        :value="props.view.doneCount"
        :max="props.view.totalCount"
        :label="props.view.chapter.title"
      />

      <button
        v-if="props.view.chapter.id === 'e09'"
        type="button"
        class="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-[12px] border border-[var(--accent)]/30 bg-[var(--accent-soft)] px-3.5 py-2 text-xs font-semibold text-[var(--accent)]"
        @click="router.push('/ramadan')"
      >
        <IconMoon class="h-4 w-4 shrink-0" />
        <span>{{ t('today.openRamadanHub') }}</span>
      </button>
    </div>

    <div class="relative space-y-1 border-t border-[var(--hairline)] pt-2">
      <button
        v-for="(lessonId, idx) in props.view.chapter.lessonIds"
        :key="lessonId"
        type="button"
        :disabled="props.view.lessonStates[lessonId] === 'locked'"
        class="press-row group relative flex min-h-[48px] w-full items-center gap-3 rounded-[14px] px-2.5 py-2.5 text-start transition-colors disabled:cursor-not-allowed disabled:opacity-65"
        :class="
          props.view.lessonStates[lessonId] === 'next'
            ? 'border border-[var(--accent)]/25 bg-[var(--accent-soft)]/55'
            : 'hover:bg-[var(--bg)]'
        "
        @click="openLesson(lessonId)"
      >
        <!-- Vertical step connector -->
        <span
          aria-hidden="true"
          class="absolute start-[23px] top-[calc(50%+14px)] bottom-[calc(-50%+10px)] w-0.5"
          :class="
            props.view.lessonStates[lessonId] === 'done'
              ? 'bg-[var(--accent)]/45'
              : 'bg-[var(--hairline)]'
          "
        />

        <span
          class="relative z-10 flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-bold tabular-nums"
          :class="{
            'bg-[var(--accent)] text-[var(--accent-fg)]':
              props.view.lessonStates[lessonId] === 'done',
            'border-2 border-[var(--accent)] bg-[var(--surface)] text-[var(--accent)]':
              props.view.lessonStates[lessonId] === 'next',
            'border border-[var(--hairline)] bg-[var(--bg)] text-[var(--muted)]':
              props.view.lessonStates[lessonId] === 'open' ||
              props.view.lessonStates[lessonId] === 'locked',
          }"
        >
          <IconCheck v-if="props.view.lessonStates[lessonId] === 'done'" class="h-4 w-4" />
          <IconLock
            v-else-if="props.view.lessonStates[lessonId] === 'locked'"
            class="h-3.5 w-3.5"
          />
          <span v-else>{{ idx + 1 }}</span>
        </span>

        <span
          class="min-w-0 flex-1 text-sm leading-snug text-[var(--text)]"
          :class="props.view.lessonStates[lessonId] === 'next' ? 'font-bold' : 'font-medium'"
        >
          {{ props.lessonTitles[lessonId] ?? lessonId }}
        </span>

        <span
          v-if="props.view.lessonStates[lessonId] === 'next'"
          class="inline-flex shrink-0 items-center gap-1 rounded-[999px] bg-[var(--accent)] px-3 py-1 text-xs font-semibold text-[var(--accent-fg)]"
        >
          <IconPlay class="h-3 w-3 shrink-0" />
          <span>{{ t('learn.start') }}</span>
        </span>
        <span
          v-else-if="lessonStatusLabel(lessonId, idx)"
          class="shrink-0 rounded-full bg-[var(--surface-2)] px-2.5 py-0.5 text-xs font-semibold text-[var(--muted)]"
        >
          {{ lessonStatusLabel(lessonId, idx) }}
        </span>
      </button>

      <!-- Chapter Review final step -->
      <button
        type="button"
        :disabled="!props.view.reviewUnlocked"
        class="press-row relative flex min-h-[48px] w-full items-center gap-3 rounded-[14px] px-2.5 py-2.5 text-start transition-colors hover:bg-[var(--bg)] disabled:cursor-not-allowed disabled:opacity-65"
        @click="openReview"
      >
        <span
          class="relative z-10 flex h-7 w-7 shrink-0 items-center justify-center rounded-full"
          :class="
            props.view.reviewPassed
              ? 'bg-[var(--gold)] text-[var(--gold-fg)]'
              : props.view.reviewUnlocked
                ? 'border-2 border-[var(--gold)] bg-[var(--surface)] text-[var(--text)]'
                : 'border border-[var(--hairline)] bg-[var(--bg)] text-[var(--muted)]'
          "
        >
          <IconCrown class="h-4 w-4" />
        </span>

        <span class="min-w-0 flex-1 text-sm font-semibold leading-snug text-[var(--text)]">
          {{ t('learn.chapterReview') }}
        </span>

        <Badge v-if="props.view.reviewPassed" tone="gold" class="shrink-0">
          {{ t('learn.chapterReviewPassed') }}
        </Badge>
        <span
          v-else-if="props.view.reviewUnlocked"
          class="shrink-0 rounded-[999px] border border-[var(--gold)] bg-[var(--gold)]/15 px-3 py-1 text-xs font-semibold text-[var(--text)]"
        >
          {{ t('learn.chapterReviewAction') }}
        </span>
        <span v-else class="shrink-0 text-xs font-medium text-[var(--muted)]">
          {{ t('learn.chapterReviewLocked') }}
        </span>
      </button>
    </div>
  </Card>
</template>
