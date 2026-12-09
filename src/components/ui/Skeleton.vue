<script setup lang="ts">
import { cn } from '@/lib/cn'

interface Props {
  class?: string
}

const props = withDefaults(defineProps<Props>(), {
  class: '',
})
</script>

<template>
  <div :class="cn('animate-pulse rounded-[12px] bg-[var(--hairline)]/80', props.class)" />
</template>
