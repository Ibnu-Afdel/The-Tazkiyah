<script setup lang="ts">
import type { LeagueTierKey } from '@shared/types'

defineProps<{
  tierKey: LeagueTierKey
  size?: number
}>()
</script>

<template>
  <svg
    :width="size ?? 40"
    :height="size ?? 40"
    viewBox="0 0 40 40"
    fill="none"
    aria-hidden="true"
    class="shrink-0"
  >
    <!-- Geometric octagram medallion frame (plants & geometry only) -->
    <rect
      x="6"
      y="6"
      width="28"
      height="28"
      rx="8"
      fill="currentColor"
      fill-opacity="0.12"
      stroke="currentColor"
      stroke-width="1.5"
      stroke-opacity="0.4"
    />

    <!-- Tier 1: Seed -->
    <template v-if="tierKey === 'seed'">
      <path
        d="M20 11C16.5 15 15 18.8 15 22C15 25.3 17.2 28 20 28C22.8 28 25 25.3 25 22C25 18.8 23.5 15 20 11Z"
        fill="currentColor"
        fill-opacity="0.22"
        stroke="currentColor"
        stroke-width="1.8"
        stroke-linejoin="round"
      />
      <path d="M20 15V25" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" />
    </template>

    <!-- Tier 2: Sprout -->
    <template v-else-if="tierKey === 'sprout'">
      <path d="M20 29V18" stroke="currentColor" stroke-width="2" stroke-linecap="round" />
      <path
        d="M20 21C16 21 13 18.5 13 15C16.5 15 19.5 17 20 21Z"
        fill="currentColor"
        fill-opacity="0.24"
        stroke="currentColor"
        stroke-width="1.6"
        stroke-linejoin="round"
      />
      <path
        d="M20 18C20.5 14 23.5 11.5 27 11.5C27 15 24 18 20 18Z"
        fill="currentColor"
        fill-opacity="0.24"
        stroke="currentColor"
        stroke-width="1.6"
        stroke-linejoin="round"
      />
    </template>

    <!-- Tier 3: Sapling -->
    <template v-else-if="tierKey === 'sapling'">
      <path d="M20 30V14" stroke="currentColor" stroke-width="2" stroke-linecap="round" />
      <path d="M20 24L14 19" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" />
      <path d="M20 20L26 15" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" />
      <circle
        cx="13.5"
        cy="18"
        r="3"
        fill="currentColor"
        fill-opacity="0.28"
        stroke="currentColor"
        stroke-width="1.4"
      />
      <circle
        cx="26.5"
        cy="14"
        r="3"
        fill="currentColor"
        fill-opacity="0.28"
        stroke="currentColor"
        stroke-width="1.4"
      />
      <circle
        cx="20"
        cy="12"
        r="3.5"
        fill="currentColor"
        fill-opacity="0.28"
        stroke="currentColor"
        stroke-width="1.4"
      />
    </template>

    <!-- Tier 4: Olive -->
    <template v-else-if="tierKey === 'olive'">
      <path
        d="M13 28C16 23 21 17 27 12"
        stroke="currentColor"
        stroke-width="1.8"
        stroke-linecap="round"
      />
      <ellipse
        cx="16"
        cy="20"
        rx="2.3"
        ry="3.6"
        transform="rotate(-25 16 20)"
        fill="currentColor"
        fill-opacity="0.26"
        stroke="currentColor"
        stroke-width="1.5"
      />
      <ellipse
        cx="23.5"
        cy="21"
        rx="2.3"
        ry="3.6"
        transform="rotate(20 23.5 21)"
        fill="currentColor"
        fill-opacity="0.26"
        stroke="currentColor"
        stroke-width="1.5"
      />
      <path
        d="M21 15C21 12 24 10 27 11C26 14 23.5 16 21 15Z"
        fill="currentColor"
        fill-opacity="0.26"
        stroke="currentColor"
        stroke-width="1.4"
      />
    </template>

    <!-- Tier 5: Palm -->
    <template v-else-if="tierKey === 'palm'">
      <path d="M20 30L19 16" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" />
      <path
        d="M19 16C15 13 12 14 10 17"
        stroke="currentColor"
        stroke-width="1.6"
        stroke-linecap="round"
      />
      <path
        d="M19 16C23 13 26 14 28 17"
        stroke="currentColor"
        stroke-width="1.6"
        stroke-linecap="round"
      />
      <path
        d="M19 16C16 11 13 11 12 13"
        stroke="currentColor"
        stroke-width="1.6"
        stroke-linecap="round"
      />
      <path
        d="M19 16C22 11 25 11 26 13"
        stroke="currentColor"
        stroke-width="1.6"
        stroke-linecap="round"
      />
      <path d="M19 16V10" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" />
    </template>

    <!-- Tier 6: Cedar -->
    <template v-else-if="tierKey === 'cedar'">
      <path d="M20 30V26" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" />
      <path
        d="M20 10L26 17H14L20 10Z"
        fill="currentColor"
        fill-opacity="0.22"
        stroke="currentColor"
        stroke-width="1.5"
        stroke-linejoin="round"
      />
      <path
        d="M20 15L28 22H12L20 15Z"
        fill="currentColor"
        fill-opacity="0.22"
        stroke="currentColor"
        stroke-width="1.5"
        stroke-linejoin="round"
      />
      <path
        d="M20 20L29 26H11L20 20Z"
        fill="currentColor"
        fill-opacity="0.22"
        stroke="currentColor"
        stroke-width="1.5"
        stroke-linejoin="round"
      />
    </template>

    <!-- Tier 7: Orchard -->
    <template v-else>
      <path
        d="M14 29V21M20 29V18M26 29V21"
        stroke="currentColor"
        stroke-width="1.6"
        stroke-linecap="round"
      />
      <circle
        cx="14"
        cy="18"
        r="3.5"
        fill="currentColor"
        fill-opacity="0.25"
        stroke="currentColor"
        stroke-width="1.4"
      />
      <circle
        cx="26"
        cy="18"
        r="3.5"
        fill="currentColor"
        fill-opacity="0.25"
        stroke="currentColor"
        stroke-width="1.4"
      />
      <circle
        cx="20"
        cy="14"
        r="4.5"
        fill="currentColor"
        fill-opacity="0.32"
        stroke="currentColor"
        stroke-width="1.5"
      />
    </template>
  </svg>
</template>
