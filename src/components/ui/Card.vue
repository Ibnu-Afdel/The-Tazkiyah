<script setup lang="ts">
import { cn } from '@/lib/cn'

interface Props {
  padding?: 'sm' | 'md' | 'none'
  class?: string
}

const props = withDefaults(defineProps<Props>(), {
  padding: 'md',
  class: '',
})
</script>

<template>
  <section
    :class="
      cn(
        'rounded-[20px] border border-[var(--hairline)] bg-[var(--surface)]',
        props.padding === 'sm' && 'p-3',
        props.padding === 'md' && 'p-4',
        props.class,
      )
    "
  >
    <slot />
  </section>
</template>
