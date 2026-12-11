<script setup lang="ts">
import { computed, onUnmounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import IconCompass from '~icons/ph/compass'
import { computeQiblaBearing } from '@shared/prayer'
import Button from '@/components/ui/Button.vue'
import Card from '@/components/ui/Card.vue'

const props = defineProps<{
  lat: number | null
  lon: number | null
  city?: string | null
}>()

const { t } = useI18n()

const heading = ref<number | null>(null)
const compassActive = ref(false)
const compassUnsupported = ref(false)

const bearing = computed(() => {
  if (props.lat === null || props.lon === null) return null
  return Math.round(computeQiblaBearing(props.lat, props.lon))
})

const pointerRotation = computed(() => {
  if (bearing.value === null) return 0
  if (heading.value === null) return bearing.value
  return (bearing.value - heading.value + 360) % 360
})

type OrientationEventWithWebkit = DeviceOrientationEvent & {
  webkitCompassHeading?: number
}

function handleOrientation(ev: DeviceOrientationEvent): void {
  const e = ev as OrientationEventWithWebkit
  if (typeof e.webkitCompassHeading === 'number' && Number.isFinite(e.webkitCompassHeading)) {
    heading.value = (e.webkitCompassHeading + 360) % 360
    return
  }
  if (typeof e.alpha === 'number' && Number.isFinite(e.alpha)) {
    heading.value = (360 - e.alpha + 360) % 360
  }
}

async function enableCompass(): Promise<void> {
  if (typeof window === 'undefined' || !('DeviceOrientationEvent' in window)) {
    compassUnsupported.value = true
    return
  }

  const DevOrientation = DeviceOrientationEvent as typeof DeviceOrientationEvent & {
    requestPermission?: () => Promise<'granted' | 'denied'>
  }

  if (typeof DevOrientation.requestPermission === 'function') {
    try {
      const perm = await DevOrientation.requestPermission()
      if (perm !== 'granted') {
        compassUnsupported.value = true
        return
      }
    } catch {
      compassUnsupported.value = true
      return
    }
  }

  window.addEventListener('deviceorientationabsolute', handleOrientation, true)
  window.addEventListener('deviceorientation', handleOrientation, true)
  compassActive.value = true
}

onUnmounted(() => {
  if (typeof window !== 'undefined') {
    window.removeEventListener('deviceorientationabsolute', handleOrientation, true)
    window.removeEventListener('deviceorientation', handleOrientation, true)
  }
})
</script>

<template>
  <Card class="flex items-center justify-between gap-4">
    <div class="min-w-0 space-y-1">
      <div
        class="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-[var(--accent)]"
      >
        <IconCompass class="h-4 w-4 shrink-0" />
        <span>{{ t('places.qiblaTitle') }}</span>
      </div>
      <p v-if="bearing !== null" class="text-sm font-bold text-[var(--text)] tabular-nums">
        {{ t('places.qiblaBearing', { deg: bearing }) }}
      </p>
      <p v-else class="text-xs text-[var(--muted)]">{{ t('places.qiblaNeedLocation') }}</p>

      <div v-if="bearing !== null && !compassActive" class="pt-1">
        <Button size="sm" variant="secondary" @click="enableCompass">
          {{ t('places.qiblaLiveCompass') }}
        </Button>
      </div>
      <p v-if="compassUnsupported" class="text-[11px] text-[var(--muted)]">
        {{ t('places.qiblaStaticHint') }}
      </p>
    </div>

    <div
      v-if="bearing !== null"
      class="relative flex h-20 w-20 shrink-0 items-center justify-center rounded-full border-2 border-[var(--hairline)] bg-[var(--bg)]"
      role="img"
      :aria-label="t('places.qiblaBearing', { deg: bearing })"
    >
      <span class="absolute top-1 text-[9px] font-bold text-[var(--muted)]">
        {{ t('places.northAbbr') }}
      </span>
      <svg
        width="48"
        height="48"
        viewBox="0 0 48 48"
        class="transition-transform duration-150 ease-[var(--ease-out)]"
        :style="{ transform: `rotate(${pointerRotation}deg)` }"
      >
        <path d="M24 6L30 26L24 22L18 26L24 6Z" fill="var(--accent)" />
        <rect x="20" y="29" width="8" height="8" rx="1.5" fill="var(--gold)" />
      </svg>
    </div>
  </Card>
</template>
