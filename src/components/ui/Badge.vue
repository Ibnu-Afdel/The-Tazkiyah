<script setup lang="ts">
import { cn } from '@/lib/cn'

interface Props {
  tone?: 'neutral' | 'accent' | 'gold' | 'flame'
  class?: string
}

const props = withDefaults(defineProps<Props>(), {
  tone: 'neutral',
  class: '',
})
</script>

<template>
  <span
    :class="
      cn(
        'inline-flex items-center gap-1 rounded-[999px] px-2.5 py-0.5 text-xs font-semibold tabular-nums',
        props.tone === 'neutral' &&
          'border border-[var(--hairline)] bg-[var(--bg)] text-[var(--muted)]',
        props.tone === 'accent' && 'bg-[var(--accent)]/15 text-[var(--accent)]',
        props.tone === 'gold' && 'bg-[var(--gold)]/20 text-[var(--text)]',
        props.tone === 'flame' && 'bg-[var(--flame)]/15 text-[var(--flame)]',
        props.class,
      )
    "
  >
    <slot />
  </span>
</template>
