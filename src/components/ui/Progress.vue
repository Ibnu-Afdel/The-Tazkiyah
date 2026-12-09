<script setup lang="ts">
import { computed } from 'vue'
import { ProgressIndicator, ProgressRoot } from 'reka-ui'
import { useI18n } from 'vue-i18n'
import { cn } from '@/lib/cn'

interface Props {
  value: number
  max?: number
  label?: string
  class?: string
}

const props = withDefaults(defineProps<Props>(), {
  max: 100,
  label: undefined,
  class: '',
})

const { locale } = useI18n()

const percent = computed(() => {
  if (props.max <= 0) return 0
  return Math.max(0, Math.min(100, (props.value / props.max) * 100))
})

const translateValue = computed(() => {
  const offset = 100 - percent.value
  return locale.value === 'ar' ? offset : -offset
})
</script>

<template>
  <ProgressRoot
    :model-value="props.value"
    :max="props.max"
    :aria-label="props.label"
    :class="
      cn('relative h-2.5 w-full overflow-hidden rounded-[999px] bg-[var(--hairline)]', props.class)
    "
  >
    <ProgressIndicator
      class="h-full w-full rounded-[999px] bg-[var(--accent)] transition-transform duration-200 ease-[cubic-bezier(0.2,0.8,0.2,1)]"
      :style="{ transform: `translateX(${translateValue}%)` }"
    />
  </ProgressRoot>
</template>
