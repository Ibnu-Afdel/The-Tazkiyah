<script setup lang="ts">
import { computed } from 'vue'
import IconCheckCircle from '~icons/ph/check-circle'
import IconXCircle from '~icons/ph/x-circle'
import type { QuestionItem } from '@shared/contentSchema'
import { fnv1a32 } from '@shared/learnSchedule'
import Card from '@/components/ui/Card.vue'

interface Props {
  question: QuestionItem
  userId: number
  selectedId: string | null
  wrongIds: string[]
  revealedCorrectId: string | null
  locked: boolean
}

const props = defineProps<Props>()
const emit = defineEmits<{
  select: [choiceId: string]
}>()

const orderedOptions = computed(() => {
  const opts = [...props.question.options]
  if (props.question.type === 'truefalse') {
    return opts
  }
  let seed = fnv1a32(`${props.userId}:${props.question.id}`)
  for (let i = opts.length - 1; i > 0; i--) {
    seed = fnv1a32(`${seed}:${i}`)
    const j = seed % (i + 1)
    const tmp = opts[i]!
    opts[i] = opts[j]!
    opts[j] = tmp
  }
  return opts
})

function optionState(id: string): 'default' | 'selected' | 'wrong' | 'correct' {
  if (props.revealedCorrectId === id) return 'correct'
  if (props.wrongIds.includes(id)) return 'wrong'
  if (props.selectedId === id) return 'selected'
  return 'default'
}
</script>

<template>
  <Card class="space-y-4 p-5">
    <h2 class="text-lg leading-snug font-bold text-[var(--text)]">
      {{ props.question.prompt }}
    </h2>

    <div class="space-y-2.5">
      <button
        v-for="(opt, idx) in orderedOptions"
        :key="opt.id"
        type="button"
        :disabled="props.locked || props.wrongIds.includes(opt.id)"
        :style="{ animationDelay: `${idx * 45}ms` }"
        class="taz-stagger flex min-h-[54px] w-full items-center justify-between gap-3 rounded-[14px] border px-4 py-3 text-start text-base font-medium transition-[background-color,border-color,opacity,transform,box-shadow] duration-150 ease-[var(--ease-out)] disabled:cursor-default"
        :class="{
          'border-[var(--hairline)] bg-[var(--bg)] text-[var(--text)] hover:border-[var(--accent)]/50':
            optionState(opt.id) === 'default',
          'taz-select-pop border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--text)] ring-1 ring-[var(--accent)]':
            optionState(opt.id) === 'selected',
          'taz-shake border-[var(--danger)] bg-[var(--danger)]/10 text-[var(--text)] opacity-75':
            optionState(opt.id) === 'wrong',
          'taz-correct-pop border-[var(--accent)] bg-[var(--accent)]/15 text-[var(--text)] ring-2 ring-[var(--accent)]/60':
            optionState(opt.id) === 'correct',
        }"
        @click="emit('select', opt.id)"
      >
        <span
          aria-hidden="true"
          class="flex h-5 w-5 shrink-0 items-center justify-center rounded-full border transition-colors duration-150"
          :class="{
            'border-[var(--hairline)] bg-[var(--surface)]': optionState(opt.id) === 'default',
            'border-[var(--accent)] bg-[var(--accent)]': optionState(opt.id) === 'selected',
            'border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-fg)]':
              optionState(opt.id) === 'correct',
            'border-[var(--danger)] bg-[var(--danger)]/15 text-[var(--danger)]':
              optionState(opt.id) === 'wrong',
          }"
        >
          <span
            v-if="optionState(opt.id) === 'selected'"
            class="taz-pop h-2 w-2 rounded-full bg-[var(--accent-fg)]"
          />
          <IconCheckCircle
            v-else-if="optionState(opt.id) === 'correct'"
            class="taz-badge-pop h-4 w-4 text-[var(--accent-fg)]"
          />
          <IconXCircle
            v-else-if="optionState(opt.id) === 'wrong'"
            class="taz-pop h-4 w-4 text-[var(--danger)]"
          />
        </span>

        <span class="min-w-0 flex-1">{{ opt.text }}</span>

        <IconCheckCircle
          v-if="optionState(opt.id) === 'correct'"
          class="taz-badge-pop h-5 w-5 shrink-0 text-[var(--accent)]"
        />
        <IconXCircle
          v-else-if="optionState(opt.id) === 'wrong'"
          class="taz-pop h-5 w-5 shrink-0 text-[var(--danger)]"
        />
      </button>
    </div>
  </Card>
</template>
