<script setup lang="ts">
import { computed } from 'vue'
import { cn } from '@/lib/cn'

interface Props {
  variant?: 'primary' | 'secondary' | 'ghost' | 'danger' | 'soft-danger'
  size?: 'sm' | 'md' | 'lg'
  type?: 'button' | 'submit' | 'reset'
  disabled?: boolean
  block?: boolean
}

const props = withDefaults(defineProps<Props>(), {
  variant: 'primary',
  size: 'md',
  type: 'button',
  disabled: false,
  block: false,
})

const classes = computed(() =>
  cn(
    'inline-flex min-h-[44px] min-w-[44px] items-center justify-center gap-2 rounded-[14px] px-4 py-2.5 text-center text-base font-semibold transition-transform duration-[var(--dur-tap)] ease-[var(--ease-spring)] active:scale-[0.98] disabled:pointer-events-none disabled:opacity-50',
    props.block && 'w-full',
    props.size === 'sm' && 'min-h-[44px] px-3.5 py-2 text-sm',
    props.size === 'lg' && 'min-h-[50px] px-5 py-3 text-base',
    props.variant === 'primary' && 'bg-[var(--accent)] text-[var(--accent-fg)]',
    props.variant === 'secondary' &&
      'border border-[var(--hairline)] bg-[var(--surface)] text-[var(--text)]',
    props.variant === 'ghost' && 'bg-transparent text-[var(--text)] hover:bg-[var(--hairline)]/40',
    props.variant === 'danger' && 'bg-[var(--danger)] text-[var(--danger-fg)]',
    props.variant === 'soft-danger' &&
      'border border-[var(--danger)]/30 bg-[var(--danger)]/10 text-[var(--danger)]',
  ),
)
</script>

<template>
  <button :type="props.type" :disabled="props.disabled" :class="classes">
    <slot />
  </button>
</template>
