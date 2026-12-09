<script setup lang="ts">
import { computed } from 'vue'
import { cn } from '@/lib/cn'

interface Props {
  variant?: 'primary' | 'secondary' | 'ghost' | 'danger'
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
    'inline-flex min-h-[44px] items-center justify-center gap-2 rounded-[14px] px-4 py-2.5 text-center text-base font-semibold transition-transform duration-120 ease-[cubic-bezier(0.2,0.8,0.2,1)] active:scale-[0.97] disabled:pointer-events-none disabled:opacity-50',
    props.block && 'w-full',
    props.size === 'sm' && 'min-h-[44px] px-3 py-2 text-sm',
    props.size === 'lg' && 'min-h-[50px] px-5 py-3 text-base',
    props.variant === 'primary' && 'bg-[var(--accent)] text-[var(--accent-fg)]',
    props.variant === 'secondary' &&
      'border border-[var(--hairline)] bg-[var(--surface)] text-[var(--text)]',
    props.variant === 'ghost' && 'bg-transparent text-[var(--text)] hover:bg-[var(--hairline)]/40',
    props.variant === 'danger' && 'bg-[var(--danger)] text-white',
  ),
)
</script>

<template>
  <button :type="props.type" :disabled="props.disabled" :class="classes">
    <slot />
  </button>
</template>
