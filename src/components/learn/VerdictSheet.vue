<script setup lang="ts">
import { ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import IconArrowSquareOut from '~icons/ph/arrow-square-out'
import IconBookOpen from '~icons/ph/book-open'
import IconCheckCircle from '~icons/ph/check-circle'
import IconXCircle from '~icons/ph/x-circle'
import type { LearnMoreResponse } from '@shared/types'
import Badge from '@/components/ui/Badge.vue'
import Button from '@/components/ui/Button.vue'
import Dialog from '@/components/ui/Dialog.vue'
import Skeleton from '@/components/ui/Skeleton.vue'
import { apiRequest } from '@/lib/api'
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

watch(
  () => [props.open, props.questionId],
  () => {
    expanded.value = false
    loadingMore.value = false
    errorMore.value = false
    moreData.value = null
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
            <div
              v-if="moreData.summary"
              class="space-y-1.5 rounded-[10px] bg-[var(--accent)]/8 p-2.5"
            >
              <Badge tone="accent">{{ t('learn.aiSummaryBadge') }}</Badge>
              <p class="text-xs leading-relaxed text-[var(--text)]">{{ moreData.summary }}</p>
            </div>

            <div class="space-y-2">
              <div
                v-for="passage in moreData.passages"
                :key="passage.id"
                class="space-y-1 border-b border-[var(--hairline)] pb-2 last:border-b-0 last:pb-0"
              >
                <p class="text-xs leading-relaxed text-[var(--text)]">{{ passage.text }}</p>
                <div
                  class="flex items-center justify-between gap-2 text-[11px] text-[var(--muted)]"
                >
                  <span>
                    {{ passage.book }} · {{ passage.author }}
                    <template v-if="passage.volume || passage.page">
                      ({{ [passage.volume, passage.page].filter(Boolean).join('/') }})
                    </template>
                  </span>
                  <a
                    :href="passage.url"
                    target="_blank"
                    rel="noopener noreferrer"
                    class="-me-2 inline-flex min-h-[44px] shrink-0 items-center gap-1 px-2 font-semibold text-[var(--accent)]"
                  >
                    <span>{{ t('learn.readPassage') }}</span>
                    <IconArrowSquareOut class="h-3 w-3" />
                  </a>
                </div>
              </div>
            </div>

            <p class="text-[11px] text-[var(--muted)]">{{ t('learn.scholarViewNote') }}</p>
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
