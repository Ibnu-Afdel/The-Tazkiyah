<script setup lang="ts">
import { computed } from 'vue'

interface Props {
  xp: number
  goal: number
  label: string
}

const props = defineProps<Props>()

const radius = 35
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
    class="relative inline-flex h-[88px] w-[88px] shrink-0 items-center justify-center"
    role="img"
    :aria-label="props.label"
  >
    <svg viewBox="0 0 88 88" class="h-[88px] w-[88px] -rotate-90">
      <!-- Subtle soft center tint when goal is met -->
      <circle v-if="goalMet" cx="44" cy="44" r="31" fill="var(--accent-soft)" opacity="0.7" />
      <!-- Inner subtle tree rings -->
      <circle
        cx="44"
        cy="44"
        r="20"
        fill="none"
        stroke="var(--hairline)"
        stroke-width="1.25"
        opacity="0.65"
      />
      <circle
        cx="44"
        cy="44"
        r="27.5"
        fill="none"
        stroke="var(--hairline)"
        stroke-width="1.25"
        opacity="0.8"
      />
      <!-- Outer track -->
      <circle cx="44" cy="44" :r="radius" fill="none" stroke="var(--hairline)" stroke-width="6.5" />
      <!-- Growth arc -->
      <circle
        cx="44"
        cy="44"
        :r="radius"
        fill="none"
        stroke="var(--accent)"
        stroke-width="6.5"
        stroke-linecap="round"
        :stroke-dasharray="circumference"
        :stroke-dashoffset="dashOffset"
        class="transition-[stroke-dashoffset] duration-300 ease-[var(--ease-out)]"
      />
    </svg>

    <div class="absolute inset-0 flex flex-col items-center justify-center text-center">
      <svg
        v-if="goalMet"
        aria-hidden="true"
        viewBox="0 0 24 24"
        class="mb-0.5 h-4 w-4 text-[var(--accent)]"
        fill="currentColor"
      >
        <path d="M12 3c4.5 2.5 6.5 6.8 4.8 11.2-3.8 1-8.1-0.6-9.8-4.4 0-3.2 2-5.4 5-6.8Z" />
      </svg>
      <span
        class="text-base font-extrabold leading-none tracking-tight tabular-nums text-[var(--text)]"
      >
        {{ props.xp }}
      </span>
      <span
        dir="ltr"
        class="mt-0.5 text-[10px] font-semibold leading-none tabular-nums text-[var(--muted)]"
      >
        /{{ props.goal }}
      </span>
    </div>
  </div>
</template>
