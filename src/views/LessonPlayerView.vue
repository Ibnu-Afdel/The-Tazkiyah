<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { onBeforeRouteLeave, useRoute, useRouter } from 'vue-router'
import IconCheckCircle from '~icons/ph/check-circle'
import IconX from '~icons/ph/x'
import type { LessonFile, QuestionItem } from '@shared/contentSchema'
import type { GradeAnswerResponse, XpResult } from '@shared/types'
import LessonSummary from '@/components/learn/LessonSummary.vue'
import QuestionCard from '@/components/learn/QuestionCard.vue'
import VerdictSheet from '@/components/learn/VerdictSheet.vue'
import Button from '@/components/ui/Button.vue'
import Card from '@/components/ui/Card.vue'
import Dialog from '@/components/ui/Dialog.vue'
import Progress from '@/components/ui/Progress.vue'
import Skeleton from '@/components/ui/Skeleton.vue'
import { apiRequest } from '@/lib/api'
import { ensureLanguageFont } from '@/lib/fonts'
import { loadChapterQuestions, loadLesson } from '@/lib/learnContent'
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

const lessonId = computed(() => String(route.params.id ?? ''))
const lesson = ref<LessonFile | null>(null)
const questionsMap = ref<Map<string, QuestionItem>>(new Map())
const loading = ref(true)
const loadError = ref<string | null>(null)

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

const confirmLeaveOpen = ref(false)
const allowLeave = ref(false)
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

const currentStep = computed(() => lesson.value?.steps[stepIndex.value] ?? null)
const totalSteps = computed(() => lesson.value?.steps.length ?? 0)
const currentQuestion = computed(() => {
  const step = currentStep.value
  if (!step || step.type === 'read') return null
  return questionsMap.value.get(step.questionId) ?? null
})
const totalQuestions = computed(
  () => lesson.value?.steps.filter((s) => s.type !== 'read').length ?? 0,
)

onMounted(async () => {
  await loadData()
})

async function loadData(): Promise<void> {
  if (!session.user) return
  loading.value = true
  loadError.value = null
  try {
    const lang = session.user.lang
    const version = session.contentVersion
    const lessonData = await loadLesson(lang, lessonId.value, version)
    const qMap = await loadChapterQuestions(lang, lessonData.chapter, version)

    if (lessonData.steps.some((s) => s.type === 'read' && s.arabic)) {
      await ensureLanguageFont('ar')
    }

    lesson.value = lessonData
    questionsMap.value = qMap
  } catch (err) {
    loadError.value = err instanceof Error ? err.message : t('learn.loadError')
  } finally {
    loading.value = false
  }
}

function resetQuestionState(): void {
  selectedChoiceId.value = null
  wrongChoiceIds.value = []
  attemptsForCurrent.value = 0
  revealedCorrectId.value = null
  stepLocked.value = false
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
      if (attempt === 1) {
        firstTryCorrectCount.value++
      }
      answers.value.push({ questionId: q.id, choiceId: choice, attempts: attempt })
      openVerdictSoon()
    } else if (attempt === 1) {
      verdictCorrect.value = false
      verdictCanRetry.value = true
      wrongChoiceIds.value = [...wrongChoiceIds.value, choice]
      selectedChoiceId.value = null
      openVerdictSoon()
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
      openVerdictSoon()
    }
  } finally {
    checking.value = false
  }
}

function handleRetry(): void {
  verdictOpen.value = false
}

async function advanceStep(): Promise<void> {
  if (finishing.value) return
  verdictOpen.value = false
  if (stepIndex.value + 1 < totalSteps.value) {
    stepIndex.value++
    resetQuestionState()
    return
  }

  finishing.value = true
  try {
    const result = await apiRequest<XpResult>(`/learn/lessons/${lessonId.value}/complete`, {
      method: 'POST',
      body: { answers: answers.value },
    })
    session.applyXpResult(result)
    void learn.loadLearnData(true)
    xpResult.value = result
  } finally {
    finishing.value = false
  }
}

function requestClose(): void {
  if (xpResult.value || (stepIndex.value === 0 && answers.value.length === 0)) {
    allowLeave.value = true
    void router.push('/learn')
    return
  }
  confirmLeaveOpen.value = true
}

function confirmLeave(): void {
  confirmLeaveOpen.value = false
  allowLeave.value = true
  void router.push('/learn')
}

onBeforeRouteLeave(() => {
  if (allowLeave.value || xpResult.value || (stepIndex.value === 0 && answers.value.length === 0)) {
    return true
  }
  confirmLeaveOpen.value = true
  return false
})
</script>

<template>
  <div class="flex min-h-[calc(100dvh-5.5rem)] flex-col justify-between gap-4">
    <div v-if="loading" class="space-y-4 pt-4">
      <Skeleton class="h-6 w-full" />
      <Skeleton class="h-56 w-full rounded-[20px]" />
    </div>

    <Card v-else-if="loadError || !lesson" class="mt-6 space-y-3">
      <p class="text-sm text-[var(--muted)]">{{ loadError ?? t('learn.loadError') }}</p>
      <div class="flex gap-2">
        <Button size="sm" @click="loadData">{{ t('app.retry') }}</Button>
        <Button variant="secondary" size="sm" @click="router.push('/learn')">
          {{ t('app.back') }}
        </Button>
      </div>
    </Card>

    <LessonSummary
      v-else-if="xpResult"
      :title="t('learn.lessonComplete')"
      :first-try-correct="firstTryCorrectCount"
      :total-questions="totalQuestions"
      :xp-result="xpResult"
      :primary-action-label="t('learn.continue')"
      @done="
        () => {
          allowLeave = true
          router.push('/learn')
        }
      "
    />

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
      <p class="text-base font-semibold text-[var(--text)]">{{ t('learn.lessonComplete') }}</p>
    </div>

    <template v-else-if="currentStep">
      <div class="space-y-4">
        <div class="flex items-center gap-3">
          <button
            type="button"
            :aria-label="t('app.close')"
            class="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-[var(--text)] hover:bg-[var(--hairline)]/60"
            @click="requestClose"
          >
            <IconX class="h-5 w-5" />
          </button>

          <Progress
            :value="stepIndex + 1"
            :max="totalSteps"
            :label="t('learn.stepProgress', { current: stepIndex + 1, total: totalSteps })"
          />
        </div>

        <Transition name="taz-step" mode="out-in">
          <Card v-if="currentStep.type === 'read'" :key="`r-${stepIndex}`" class="space-y-4 p-5">
            <p class="text-xs font-semibold text-[var(--muted)]">{{ lesson.title }}</p>
            <h2 class="text-[20px] font-bold text-[var(--text)]">{{ currentStep.title }}</h2>
            <p
              v-if="currentStep.arabic"
              dir="rtl"
              lang="ar"
              class="rounded-[14px] bg-[var(--sand)] p-4 text-[18.5px] leading-[1.85] text-[var(--text)]"
              style="font-family: var(--font-ar)"
            >
              {{ currentStep.arabic }}
            </p>
            <p class="text-base leading-relaxed text-[var(--text)]">{{ currentStep.body }}</p>
          </Card>

          <QuestionCard
            v-else-if="currentQuestion && session.user"
            :key="`q-${currentQuestion.id}`"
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
          v-if="currentStep.type === 'read'"
          block
          size="lg"
          :disabled="finishing"
          @click="advanceStep"
        >
          {{ stepIndex + 1 === totalSteps ? t('learn.finish') : t('learn.continue') }}
        </Button>

        <Button
          v-else-if="!stepLocked"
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
          <span>{{ stepIndex + 1 === totalSteps ? t('learn.finish') : t('learn.continue') }}</span>
        </Button>
      </div>

      <VerdictSheet
        v-if="currentQuestion"
        v-model:open="verdictOpen"
        :correct="verdictCorrect"
        :can-retry="verdictCanRetry"
        :explanation="currentQuestion.explanation"
        :source="currentQuestion.source"
        :question-id="currentQuestion.id"
        :is-last="stepIndex + 1 === totalSteps"
        :finishing="finishing"
        @retry="handleRetry"
        @next="advanceStep"
      />
    </template>

    <Dialog
      v-model:open="confirmLeaveOpen"
      :title="t('learn.leaveTitle')"
      :description="t('learn.leaveBody')"
    >
      <div class="mt-4 flex flex-col gap-2 sm:flex-row sm:justify-end">
        <Button variant="secondary" @click="confirmLeaveOpen = false">
          {{ t('learn.leaveStay') }}
        </Button>
        <Button variant="danger" @click="confirmLeave">
          {{ t('learn.leaveConfirm') }}
        </Button>
      </div>
    </Dialog>
  </div>
</template>
