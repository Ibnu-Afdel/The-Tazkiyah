<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute, useRouter } from 'vue-router'
import IconCheckCircle from '~icons/ph/check-circle'
import IconCrown from '~icons/ph/crown'
import IconX from '~icons/ph/x'
import type { QuestionItem } from '@shared/contentSchema'
import type { ChapterReviewCompleteResponse, GradeAnswerResponse } from '@shared/types'
import LessonSummary from '@/components/learn/LessonSummary.vue'
import QuestionCard from '@/components/learn/QuestionCard.vue'
import VerdictSheet from '@/components/learn/VerdictSheet.vue'
import Button from '@/components/ui/Button.vue'
import Card from '@/components/ui/Card.vue'
import Progress from '@/components/ui/Progress.vue'
import Skeleton from '@/components/ui/Skeleton.vue'
import { apiRequest } from '@/lib/api'
import { loadChapterQuestions, loadChapters } from '@/lib/learnContent'
import { useLearnStore } from '@/stores/learn'
import { useSessionStore } from '@/stores/session'

interface SubmittedAnswer {
  questionId: string
  choiceId: string
  attempts: number
}

const { t } = useI18n()
const route = useRoute()
const router = useRouter()
const session = useSessionStore()
const learn = useLearnStore()

const chapterId = computed(() => String(route.params.id ?? ''))
const questions = ref<QuestionItem[]>([])
const loading = ref(true)
const loadError = ref<string | null>(null)

const stepIndex = ref(0)
const selectedChoiceId = ref<string | null>(null)
const wrongChoiceIds = ref<string[]>([])
const revealedCorrectId = ref<string | null>(null)
const stepLocked = ref(false)
const checking = ref(false)

const verdictOpen = ref(false)
const verdictCorrect = ref(false)

const answers = ref<SubmittedAnswer[]>([])
const firstTryCorrectCount = ref(0)
const finishing = ref(false)
const reviewResult = ref<ChapterReviewCompleteResponse | null>(null)
let verdictTimer: ReturnType<typeof setTimeout> | null = null

function openVerdictSoon(): void {
  if (verdictTimer !== null) clearTimeout(verdictTimer)
  verdictTimer = setTimeout(() => {
    verdictOpen.value = true
    verdictTimer = null
  }, 210)
}

onUnmounted(() => {
  if (verdictTimer !== null) clearTimeout(verdictTimer)
})

const currentQuestion = computed(() => questions.value[stepIndex.value] ?? null)

onMounted(() => {
  void loadReview()
})

async function loadReview(): Promise<void> {
  if (!session.user) return
  loading.value = true
  loadError.value = null
  stepIndex.value = 0
  selectedChoiceId.value = null
  wrongChoiceIds.value = []
  revealedCorrectId.value = null
  stepLocked.value = false
  answers.value = []
  firstTryCorrectCount.value = 0
  reviewResult.value = null

  try {
    const lang = session.user.lang
    const version = session.contentVersion
    const [chaptersFile, qMap] = await Promise.all([
      loadChapters(lang, version),
      loadChapterQuestions(lang, chapterId.value, version),
    ])
    const chapter = chaptersFile.chapters.find((c) => c.id === chapterId.value)
    if (!chapter) {
      throw new Error(t('learn.loadError'))
    }
    questions.value = chapter.reviewQuestionIds
      .map((id) => qMap.get(id))
      .filter((q): q is QuestionItem => Boolean(q))
  } catch (err) {
    loadError.value = err instanceof Error ? err.message : t('learn.loadError')
  } finally {
    loading.value = false
  }
}

async function handleCheck(): Promise<void> {
  const q = currentQuestion.value
  const choice = selectedChoiceId.value
  if (!q || !choice || checking.value) return

  checking.value = true
  try {
    // Chapter review gives one attempt per question (attempt = 2 reveals correctId on miss)
    const res = await apiRequest<GradeAnswerResponse>('/learn/answer', {
      method: 'POST',
      body: { questionId: q.id, choiceId: choice, attempt: 2 },
    })

    if (res.correct) {
      firstTryCorrectCount.value++
      verdictCorrect.value = true
      revealedCorrectId.value = choice
    } else {
      verdictCorrect.value = false
      wrongChoiceIds.value = [choice]
      revealedCorrectId.value = res.correctId ?? null
    }
    stepLocked.value = true
    answers.value.push({ questionId: q.id, choiceId: choice, attempts: 1 })
    openVerdictSoon()
  } finally {
    checking.value = false
  }
}

async function advanceStep(): Promise<void> {
  if (finishing.value) return
  verdictOpen.value = false
  if (stepIndex.value + 1 < questions.value.length) {
    stepIndex.value++
    selectedChoiceId.value = null
    wrongChoiceIds.value = []
    revealedCorrectId.value = null
    stepLocked.value = false
    return
  }

  finishing.value = true
  try {
    const result = await apiRequest<ChapterReviewCompleteResponse>(
      `/learn/chapters/${chapterId.value}/review/complete`,
      {
        method: 'POST',
        body: { answers: answers.value },
      },
    )
    if (result.xpResult) {
      session.applyXpResult(result.xpResult)
    }
    void learn.loadLearnData(true)
    reviewResult.value = result
  } finally {
    finishing.value = false
  }
}
</script>

<template>
  <div class="flex min-h-[calc(100dvh-2rem)] flex-col justify-between gap-4">
    <div v-if="loading" class="space-y-4 pt-4">
      <Skeleton class="h-6 w-full" />
      <Skeleton class="h-56 w-full rounded-[20px]" />
    </div>

    <Card v-else-if="loadError || questions.length === 0" class="mt-6 space-y-3">
      <p class="text-sm text-[var(--muted)]">{{ loadError ?? t('learn.loadError') }}</p>
      <Button variant="secondary" size="sm" @click="router.push('/learn')">
        {{ t('app.back') }}
      </Button>
    </Card>

    <LessonSummary
      v-else-if="reviewResult && reviewResult.passed && reviewResult.xpResult"
      :title="t('learn.chapterReviewPassedTitle')"
      :first-try-correct="reviewResult.correct"
      :total-questions="reviewResult.total"
      :xp-result="reviewResult.xpResult"
      :primary-action-label="t('learn.continue')"
      @done="router.push('/learn')"
    />

    <div v-else-if="reviewResult" class="space-y-4 py-6">
      <Card class="space-y-4 p-6 text-center">
        <div
          class="mx-auto flex h-12 w-12 items-center justify-center rounded-full"
          :class="
            reviewResult.passed
              ? 'bg-[var(--gold)]/20 text-[var(--text)]'
              : 'bg-[var(--hairline)] text-[var(--muted)]'
          "
        >
          <IconCrown class="h-7 w-7" />
        </div>
        <h1 class="text-[22px] font-bold">
          {{
            reviewResult.passed
              ? t('learn.chapterReviewPassedTitle')
              : t('learn.chapterReviewTryAgainTitle')
          }}
        </h1>
        <p class="text-sm text-[var(--muted)]">
          {{
            t('learn.chapterReviewPassHint', {
              correct: reviewResult.correct,
              total: reviewResult.total,
              required: reviewResult.required,
            })
          }}
        </p>

        <div class="flex flex-col gap-2 pt-2">
          <Button v-if="!reviewResult.passed" block size="lg" @click="loadReview">
            {{ t('learn.tryAgain') }}
          </Button>
          <Button
            :variant="reviewResult.passed ? 'primary' : 'secondary'"
            block
            size="lg"
            @click="router.push('/learn')"
          >
            {{ t('learn.continue') }}
          </Button>
        </div>
      </Card>
    </div>

    <div
      v-else-if="finishing"
      class="flex flex-1 flex-col items-center justify-center gap-4 py-12 text-center"
    >
      <div class="relative flex h-20 w-20 items-center justify-center">
        <span
          aria-hidden="true"
          class="absolute inset-0 animate-ping rounded-full bg-[var(--accent)]/20"
        />
        <span
          aria-hidden="true"
          class="relative flex h-16 w-16 items-center justify-center rounded-full bg-[var(--accent-soft)] text-[var(--accent)]"
        >
          <IconCheckCircle class="h-8 w-8 animate-pulse" />
        </span>
      </div>
      <p class="text-base font-semibold text-[var(--text)]">{{ t('learn.reviewComplete') }}</p>
    </div>

    <template v-else-if="currentQuestion && session.user">
      <div class="space-y-4">
        <div class="flex items-center gap-3">
          <button
            type="button"
            :aria-label="t('app.close')"
            class="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-[var(--text)] hover:bg-[var(--hairline)]/60"
            @click="router.push('/learn')"
          >
            <IconX class="h-5 w-5" />
          </button>

          <Progress
            :value="stepIndex + 1"
            :max="questions.length"
            :label="t('learn.stepProgress', { current: stepIndex + 1, total: questions.length })"
          />
        </div>

        <Transition name="taz-step" mode="out-in">
          <QuestionCard
            :key="currentQuestion.id"
            :question="currentQuestion"
            :user-id="session.user.id"
            :selected-id="selectedChoiceId"
            :wrong-ids="wrongChoiceIds"
            :revealed-correct-id="revealedCorrectId"
            :locked="stepLocked"
            @select="selectedChoiceId = $event"
          />
        </Transition>
      </div>

      <div class="pb-2">
        <Button
          v-if="!stepLocked"
          block
          size="lg"
          :disabled="!selectedChoiceId || checking"
          @click="handleCheck"
        >
          <span
            v-if="checking"
            aria-hidden="true"
            class="h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent"
          />
          <span>{{ t('learn.checkAnswer') }}</span>
        </Button>
        <Button v-else block size="lg" :disabled="finishing" @click="advanceStep">
          <span
            v-if="finishing"
            aria-hidden="true"
            class="h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent"
          />
          <span>{{
            stepIndex + 1 === questions.length ? t('learn.finish') : t('learn.continue')
          }}</span>
        </Button>
      </div>

      <VerdictSheet
        v-model:open="verdictOpen"
        :correct="verdictCorrect"
        :can-retry="false"
        :explanation="currentQuestion.explanation"
        :source="currentQuestion.source"
        :question-id="currentQuestion.id"
        :is-last="stepIndex + 1 === questions.length"
        :finishing="finishing"
        @retry="verdictOpen = false"
        @next="advanceStep"
      />
    </template>
  </div>
</template>
