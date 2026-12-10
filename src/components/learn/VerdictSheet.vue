<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import IconCheckCircle from '~icons/ph/check-circle'
import IconXCircle from '~icons/ph/x-circle'
import Button from '@/components/ui/Button.vue'
import Dialog from '@/components/ui/Dialog.vue'

interface Props {
  open: boolean
  correct: boolean
  canRetry: boolean
  explanation: string
  source: string
  isLast: boolean
}

const props = defineProps<Props>()
const emit = defineEmits<{
  'update:open': [value: boolean]
  retry: []
  next: []
}>()

const { t } = useI18n()
</script>

<template>
  <Dialog
    :open="props.open"
    :sheet="true"
    :title="props.correct ? t('learn.correct') : t('learn.notQuite')"
    @update:open="emit('update:open', $event)"
  >
    <div class="space-y-4">
      <div class="flex items-center gap-2.5">
        <IconCheckCircle v-if="props.correct" class="h-6 w-6 shrink-0 text-[var(--accent)]" />
        <IconXCircle v-else class="h-6 w-6 shrink-0 text-[var(--danger)]" />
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

      <Button v-if="!props.correct && props.canRetry" block size="lg" @click="emit('retry')">
        {{ t('learn.tryAgain') }}
      </Button>
      <Button v-else block size="lg" @click="emit('next')">
        {{ props.isLast ? t('learn.finish') : t('learn.continue') }}
      </Button>
    </div>
  </Dialog>
</template>
