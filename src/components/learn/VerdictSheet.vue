<script setup lang="ts">
import { ref, useId, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import IconBookOpen from '~icons/ph/book-open'
import IconCheckCircle from '~icons/ph/check-circle'
import IconSpinner from '~icons/ph/circle-notch-bold'
import IconSend from '~icons/ph/paper-plane-right-fill'
import IconXCircle from '~icons/ph/x-circle'
import { ASK_MAX_CHARS, ASK_MIN_CHARS } from '@shared/learnAsk'
import type { LearnAskResponse, LearnMoreResponse } from '@shared/types'
import PassageList from '@/components/learn/PassageList.vue'
import Button from '@/components/ui/Button.vue'
import Dialog from '@/components/ui/Dialog.vue'
import Skeleton from '@/components/ui/Skeleton.vue'
import { ApiClientError, apiRequest } from '@/lib/api'
import { useSessionStore } from '@/stores/session'

interface Props {
  open: boolean
  correct: boolean
  canRetry: boolean
  explanation: string
  source: string
  isLast: boolean
  questionId?: string
  finishing?: boolean
}

const props = withDefaults(defineProps<Props>(), {
  questionId: undefined,
  finishing: false,
})
const emit = defineEmits<{
  'update:open': [value: boolean]
  retry: []
  next: []
}>()

const { t } = useI18n()
const session = useSessionStore()

const expanded = ref(false)
const loadingMore = ref(false)
const errorMore = ref(false)
const moreData = ref<LearnMoreResponse | null>(null)

const askInputId = useId()
const askText = ref('')
const asking = ref(false)
const askedQuestion = ref('')
const askResult = ref<LearnAskResponse | null>(null)
const askError = ref<string | null>(null)
const askLeft = ref<number | null>(null)

async function ask(): Promise<void> {
  const question = askText.value.trim()
  if (!props.questionId || asking.value || question.length < ASK_MIN_CHARS) return
  asking.value = true
  askError.value = null
  askResult.value = null
  askedQuestion.value = question
  try {
    const res = await apiRequest<LearnAskResponse>('/learn/ask', {
      method: 'POST',
      body: { questionId: props.questionId, question, lang: session.user?.lang ?? 'en' },
    })
    askResult.value = res
    askLeft.value = res.left
    askText.value = ''
  } catch (err) {
    const code = err instanceof ApiClientError ? err.code : ''
    if (code === 'ask_limit') askLeft.value = 0
    askError.value =
      code === 'ask_limit' || code === 'ask_busy' ? t(`learn.${code}`) : t('learn.learnMoreError')
  } finally {
    asking.value = false
  }
}

watch(
  () => [props.open, props.questionId],
  () => {
    expanded.value = false
    loadingMore.value = false
    errorMore.value = false
    moreData.value = null
    askText.value = ''
    askResult.value = null
    askError.value = null
  },
)

async function loadLearnMore(): Promise<void> {
  if (!props.questionId) return
  if (expanded.value && moreData.value) {
    expanded.value = false
    return
  }
  expanded.value = true
  if (moreData.value) return

  loadingMore.value = true
  errorMore.value = false
  try {
    const lang = session.user?.lang ?? 'en'
    moreData.value = await apiRequest<LearnMoreResponse>(
      `/learn/more/${encodeURIComponent(props.questionId)}?lang=${lang}`,
    )
  } catch {
    errorMore.value = true
  } finally {
    loadingMore.value = false
  }
}
</script>

<template>
  <Dialog
    :open="props.open"
    :sheet="true"
    :title="props.correct ? t('learn.correct') : t('learn.notQuite')"
    @update:open="emit('update:open', $event)"
  >
    <div class="space-y-4">
      <div
        class="flex items-center gap-3 rounded-[14px] px-3.5 py-2.5"
        :class="
          props.correct
            ? 'bg-[var(--accent-soft)] text-[var(--text)]'
            : 'bg-[var(--danger)]/10 text-[var(--text)]'
        "
      >
        <span
          class="taz-badge-pop flex h-9 w-9 shrink-0 items-center justify-center rounded-full"
          :class="
            props.correct
              ? 'bg-[var(--accent)] text-[var(--accent-fg)]'
              : 'bg-[var(--danger)] text-[var(--danger-fg)]'
          "
        >
          <IconCheckCircle v-if="props.correct" class="h-5 w-5" />
          <IconXCircle v-else class="h-5 w-5" />
        </span>
        <p class="text-sm font-semibold text-[var(--text)]">
          {{
            props.correct
              ? t('learn.correct')
              : props.canRetry
                ? t('learn.retryHint')
                : t('learn.answerRevealed')
          }}
        </p>
      </div>

      <div
        v-if="props.correct || !props.canRetry"
        class="space-y-2 rounded-[14px] border border-[var(--hairline)] bg-[var(--bg)] p-3.5"
      >
        <p class="text-sm leading-relaxed text-[var(--text)]">{{ props.explanation }}</p>
        <p class="text-xs text-[var(--muted)]">
          <span class="font-semibold">{{ t('learn.sourceLabel') }}: </span>
          <span>{{ props.source }}</span>
        </p>
      </div>

      <div
        v-if="
          session.flags.learnMore &&
          session.online &&
          props.questionId &&
          (props.correct || !props.canRetry)
        "
        class="space-y-2.5"
      >
        <Button size="sm" variant="secondary" class="w-full" @click="loadLearnMore">
          <IconBookOpen class="h-4 w-4" />
          <span>{{ t('learn.learnMoreAction') }}</span>
        </Button>

        <div
          v-if="expanded"
          class="taz-pop space-y-3 rounded-[14px] border border-[var(--hairline)] p-3"
        >
          <div v-if="loadingMore" class="space-y-2">
            <Skeleton class="h-14 w-full rounded-[10px]" />
            <Skeleton class="h-20 w-full rounded-[10px]" />
          </div>

          <p v-else-if="errorMore" class="text-xs text-[var(--danger)]">
            {{ t('learn.learnMoreError') }}
          </p>

          <template v-else-if="moreData">
            <PassageList :summary="moreData.summary" :passages="moreData.passages" />
            <p class="text-[11px] text-[var(--muted)]">{{ t('learn.scholarViewNote') }}</p>

            <form class="space-y-2 border-t border-[var(--hairline)] pt-3" @submit.prevent="ask">
              <label :for="askInputId" class="text-xs font-semibold text-[var(--text)]">
                {{ t('learn.askTitle') }}
              </label>
              <div class="flex items-end gap-2">
                <textarea
                  :id="askInputId"
                  v-model="askText"
                  rows="2"
                  :minlength="ASK_MIN_CHARS"
                  :maxlength="ASK_MAX_CHARS"
                  enterkeyhint="send"
                  :placeholder="t('learn.askPlaceholder')"
                  :disabled="asking || askLeft === 0"
                  class="min-h-[44px] min-w-0 flex-1 resize-none rounded-[12px] border border-[var(--hairline)] bg-[var(--bg)] px-3 py-2 text-base text-[var(--text)] focus-visible:border-[var(--accent)] focus-visible:ring-2 focus-visible:ring-[var(--accent)]/25 focus-visible:outline-none"
                  @keydown.enter.exact.prevent="ask"
                />
                <Button
                  type="submit"
                  size="sm"
                  :aria-label="t('learn.askSend')"
                  :disabled="asking || askText.trim().length < ASK_MIN_CHARS || askLeft === 0"
                >
                  <IconSpinner v-if="asking" class="h-4 w-4 animate-spin" />
                  <IconSend v-else class="h-4 w-4 rtl:-scale-x-100" />
                </Button>
              </div>
              <p class="text-[11px] text-[var(--muted)]">
                {{ askLeft === null ? t('learn.askHint') : t('learn.askLeft', { n: askLeft }) }}
              </p>
            </form>

            <div v-if="askError" class="text-xs text-[var(--danger)]">{{ askError }}</div>
            <div
              v-else-if="askResult"
              class="taz-pop space-y-2 rounded-[12px] border border-[var(--hairline)] p-2.5"
            >
              <p dir="auto" class="text-xs font-semibold text-[var(--text)]">{{ askedQuestion }}</p>
              <PassageList
                v-if="askResult.kind === 'answer'"
                :summary="askResult.summary"
                :passages="askResult.passages"
              />
              <p v-else class="text-xs text-[var(--muted)]">
                {{ t(`learn.askDeclined.${askResult.kind}`) }}
              </p>
            </div>
          </template>
        </div>
      </div>

      <Button v-if="!props.correct && props.canRetry" block size="lg" @click="emit('retry')">
        {{ t('learn.tryAgain') }}
      </Button>
      <Button v-else block size="lg" :disabled="props.finishing" @click="emit('next')">
        <span
          v-if="props.finishing"
          aria-hidden="true"
          class="h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent"
        />
        <span>{{ props.isLast ? t('learn.finish') : t('learn.continue') }}</span>
      </Button>
    </div>
  </Dialog>
</template>
