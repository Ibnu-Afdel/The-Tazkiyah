<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'
import IconX from '~icons/ph/x'
import type { QuestionItem } from '@shared/contentSchema'
import type { GradeAnswerResponse, QuickReviewStartResponse, XpResult } from '@shared/types'
import LessonSummary from '@/components/learn/LessonSummary.vue'
import QuestionCard from '@/components/learn/QuestionCard.vue'
import VerdictSheet from '@/components/learn/VerdictSheet.vue'
import Button from '@/components/ui/Button.vue'
import Card from '@/components/ui/Card.vue'
import Progress from '@/components/ui/Progress.vue'
import Skeleton from '@/components/ui/Skeleton.vue'
import { ApiClientError, apiRequest } from '@/lib/api'
import { loadChapterQuestions } from '@/lib/learnContent'
import { useLearnStore } from '@/stores/learn'
import { useSessionStore } from '@/stores/session'

interface SubmittedAnswer {
  questionId: string
  choiceId: string
  attempts: number
}

const { t } = useI18n()
const router = useRouter()
const session = useSessionStore()
const learn = useLearnStore()

const questions = ref<QuestionItem[]>([])
const loading = ref(true)
const loadError = ref<string | null>(null)
const notEnoughLessons = ref(false)

const stepIndex = ref(0)
const selectedChoiceId = ref<string | null>(null)
const wrongChoiceIds = ref<string[]>([])
const attemptsForCurrent = ref(0)
const revealedCorrectId = ref<string | null>(null)
const stepLocked = ref(false)
const checking = ref(false)

const verdictOpen = ref(false)
const verdictCorrect = ref(false)
const verdictCanRetry = ref(false)

const answers = ref<SubmittedAnswer[]>([])
const firstTryCorrectCount = ref(0)
const finishing = ref(false)
const xpResult = ref<XpResult | null>(null)

const currentQuestion = computed(() => questions.value[stepIndex.value] ?? null)

onMounted(() => {
  void loadReview()
})

async function loadReview(): Promise<void> {
  if (!session.user) return
  loading.value = true
  loadError.value = null
  notEnoughLessons.value = false
  try {
    const start = await apiRequest<QuickReviewStartResponse>('/learn/review/start', {
      method: 'POST',
    })
    const chapterIds = [...new Set(Object.values(start.chapterByQuestion))]
    const maps = await Promise.all(
      chapterIds.map((id) => loadChapterQuestions(session.user!.lang, id, session.contentVersion)),
    )
    const combined = new Map<string, QuestionItem>()
    for (const m of maps) {
      for (const [k, v] of m.entries()) {
        combined.set(k, v)
      }
    }
    questions.value = start.questionIds
      .map((id) => combined.get(id))
      .filter((q): q is QuestionItem => Boolean(q))
  } catch (err) {
    if (err instanceof ApiClientError && err.code === 'not_enough_lessons') {
      notEnoughLessons.value = true
    } else {
      loadError.value = err instanceof Error ? err.message : t('learn.loadError')
    }
  } finally {
    loading.value = false
  }
}

async function handleCheck(): Promise<void> {
  const q = currentQuestion.value
  const choice = selectedChoiceId.value
  if (!q || !choice || checking.value) return

  checking.value = true
  const attempt = attemptsForCurrent.value + 1
  attemptsForCurrent.value = attempt

  try {
    const res = await apiRequest<GradeAnswerResponse>('/learn/answer', {
      method: 'POST',
      body: { questionId: q.id, choiceId: choice, attempt },
    })

    if (res.correct) {
      verdictCorrect.value = true
      verdictCanRetry.value = false
      revealedCorrectId.value = choice
      stepLocked.value = true
      if (attempt === 1) firstTryCorrectCount.value++
      answers.value.push({ questionId: q.id, choiceId: choice, attempts: attempt })
      verdictOpen.value = true
    } else if (attempt === 1) {
      verdictCorrect.value = false
      verdictCanRetry.value = true
      wrongChoiceIds.value = [...wrongChoiceIds.value, choice]
      selectedChoiceId.value = null
      verdictOpen.value = true
    } else {
      verdictCorrect.value = false
      verdictCanRetry.value = false
      wrongChoiceIds.value = [...wrongChoiceIds.value, choice]
      revealedCorrectId.value = res.correctId ?? null
      stepLocked.value = true
      answers.value.push({
        questionId: q.id,
        choiceId: res.correctId ?? choice,
        attempts: attempt,
      })
      verdictOpen.value = true
    }
  } finally {
    checking.value = false
  }
}

async function advanceStep(): Promise<void> {
  verdictOpen.value = false
  if (stepIndex.value + 1 < questions.value.length) {
    stepIndex.value++
    selectedChoiceId.value = null
    wrongChoiceIds.value = []
    attemptsForCurrent.value = 0
    revealedCorrectId.value = null
    stepLocked.value = false
    return
  }

  finishing.value = true
  try {
    const result = await apiRequest<XpResult>('/learn/review/complete', {
      method: 'POST',
      body: { answers: answers.value },
    })
    session.applyXpResult(result)
    await learn.loadLearnData(true)
    xpResult.value = result
  } finally {
    finishing.value = false
  }
}
</script>

<template>
  <div class="flex min-h-[calc(100dvh-5.5rem)] flex-col justify-between gap-4">
    <div v-if="loading" class="space-y-4 pt-4">
      <Skeleton class="h-6 w-full" />
      <Skeleton class="h-56 w-full rounded-[20px]" />
    </div>

    <Card
      v-else-if="notEnoughLessons || (!loadError && questions.length === 0)"
      class="mt-6 space-y-3 py-6 text-center"
    >
      <h1 class="text-lg font-bold text-[var(--text)]">{{ t('learn.reviewNotReadyTitle') }}</h1>
      <p class="text-sm text-[var(--muted)]">{{ t('learn.reviewNotReadyBody') }}</p>
      <div class="pt-1">
        <Button size="sm" @click="router.push('/learn')">
          {{ t('today.openLearn') }}
        </Button>
      </div>
    </Card>

    <Card v-else-if="loadError" class="mt-6 space-y-3">
      <p class="text-sm text-[var(--muted)]">{{ loadError }}</p>
      <div class="flex gap-2">
        <Button size="sm" @click="loadReview">{{ t('app.retry') }}</Button>
        <Button variant="secondary" size="sm" @click="router.push('/learn')">
          {{ t('app.back') }}
        </Button>
      </div>
    </Card>

    <LessonSummary
      v-else-if="xpResult"
      :title="t('learn.reviewComplete')"
      :first-try-correct="firstTryCorrectCount"
      :total-questions="questions.length"
      :xp-result="xpResult"
      :primary-action-label="t('learn.continue')"
      @done="router.push('/learn')"
    />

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
          {{ t('learn.checkAnswer') }}
        </Button>
        <Button v-else block size="lg" :disabled="finishing" @click="advanceStep">
          {{ stepIndex + 1 === questions.length ? t('learn.finish') : t('learn.continue') }}
        </Button>
      </div>

      <VerdictSheet
        v-model:open="verdictOpen"
        :correct="verdictCorrect"
        :can-retry="verdictCanRetry"
        :explanation="currentQuestion.explanation"
        :source="currentQuestion.source"
        :question-id="currentQuestion.id"
        :is-last="stepIndex + 1 === questions.length"
        @retry="verdictOpen = false"
        @next="advanceStep"
      />
    </template>
  </div>
</template>
