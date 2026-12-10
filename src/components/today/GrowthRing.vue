<script setup lang="ts">
import { computed } from 'vue'

interface Props {
  xp: number
  goal: number
  label: string
}

const props = defineProps<Props>()

const radius = 34
const circumference = 2 * Math.PI * radius
const ratio = computed(() => {
  if (props.goal <= 0) return 0
  return Math.max(0, Math.min(1, props.xp / props.goal))
})
const dashOffset = computed(() => circumference * (1 - ratio.value))
const goalMet = computed(() => props.xp >= props.goal)
</script>

<template>
  <div
    class="relative inline-flex h-22 w-22 shrink-0 items-center justify-center"
    role="img"
    :aria-label="props.label"
  >
    <svg viewBox="0 0 88 88" class="h-22 w-22 -rotate-90">
      <!-- Inner subtle tree rings -->
      <circle
        cx="44"
        cy="44"
        r="20"
        fill="none"
        stroke="var(--hairline)"
        stroke-width="1.5"
        opacity="0.7"
      />
      <circle
        cx="44"
        cy="44"
        r="27"
        fill="none"
        stroke="var(--hairline)"
        stroke-width="1.5"
        opacity="0.85"
      />
      <!-- Outer track -->
      <circle cx="44" cy="44" :r="radius" fill="none" stroke="var(--hairline)" stroke-width="7" />
      <!-- Growth arc -->
      <circle
        cx="44"
        cy="44"
        :r="radius"
        fill="none"
        stroke="var(--accent)"
        stroke-width="7"
        stroke-linecap="round"
        :stroke-dasharray="circumference"
        :stroke-dashoffset="dashOffset"
        class="transition-[stroke-dashoffset] duration-600 ease-[cubic-bezier(0.2,0.8,0.2,1)]"
      />
    </svg>

    <div class="absolute inset-0 flex flex-col items-center justify-center text-center">
      <svg
        v-if="goalMet"
        aria-hidden="true"
        viewBox="0 0 24 24"
        class="h-5 w-5 text-[var(--accent)]"
        fill="currentColor"
      >
        <path d="M12 3c4.5 2.5 6.5 6.8 4.8 11.2-3.8 1-8.1-0.6-9.8-4.4 0-3.2 2-5.4 5-6.8Z" />
      </svg>
      <span class="text-sm font-bold leading-none tabular-nums text-[var(--text)]">
        {{ props.xp }}
      </span>
      <span
        dir="ltr"
        class="mt-0.5 text-[10px] font-medium leading-none tabular-nums text-[var(--muted)]"
      >
        /{{ props.goal }}
      </span>
    </div>
  </div>
</template>
