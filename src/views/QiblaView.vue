<script setup lang="ts">
// Live qibla compass, as in the Telegram app: the top of the phone is the top of the dial, the
// dial turns so north stays north, and the Kaaba sits where the qibla is.
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import IconCheck from '~icons/ph/check-circle-fill'
import IconSpinner from '~icons/ph/circle-notch'
import IconCompass from '~icons/ph/compass'
import IconCrosshair from '~icons/ph/crosshair-simple'
import IconPhone from '~icons/ph/device-mobile'
import IconFigureEight from '~icons/ph/infinity'
import IconMagnet from '~icons/ph/magnet'
import IconPin from '~icons/ph/map-pin'
import IconTurnLeft from '~icons/ph/arrow-arc-left'
import IconTurnRight from '~icons/ph/arrow-arc-right'
import type { CityPreset } from '@shared/cities'
import { haversineKm } from '@shared/iftar'
import { computeQiblaBearing, KAABA_COORDS } from '@shared/prayer'
import {
  compassPoint,
  formatDistance,
  isFacing,
  MAX_TILT_DEG,
  smoothHeading,
  turnToQibla,
} from '@shared/qibla'
import CityPickerSheet from '@/components/iftar/CityPickerSheet.vue'
import Button from '@/components/ui/Button.vue'
import Card from '@/components/ui/Card.vue'
import {
  compassNeedsPermission,
  getLocation,
  requestCompassPermission,
  watchHeading,
  type CompassReading,
  type GeoFix,
} from '@/lib/geo'
import { useSessionStore } from '@/stores/session'

const { t } = useI18n()
const session = useSessionStore()
const units = { m: (n: string) => t('units.m', { n }), km: (n: string) => t('units.km', { n }) }

const fix = ref<GeoFix | null>(null)
const pickedCity = ref<CityPreset | null>(null)
const locating = ref(false)
const locationError = ref<'denied' | 'unavailable' | null>(null)
const citySheetOpen = ref(false)

const savedCity = computed(() => {
  const s = session.settings
  return s?.prayerLat != null && s.prayerLon != null
    ? { lat: s.prayerLat, lon: s.prayerLon, name: s.prayerCity ?? '' }
    : null
})
const origin = computed<GeoFix | null>(() => fix.value ?? pickedCity.value ?? savedCity.value)
const placeName = computed(() =>
  fix.value ? t('qibla.yourLocation') : (pickedCity.value?.name ?? savedCity.value?.name ?? ''),
)
const bearing = computed(() =>
  origin.value ? computeQiblaBearing(origin.value.lat, origin.value.lon) : null,
)
const point = computed(() =>
  bearing.value === null ? '' : t(`qibla.point${compassPoint(bearing.value)}`),
)
const distance = computed(() =>
  origin.value
    ? formatDistance(
        haversineKm(origin.value.lat, origin.value.lon, KAABA_COORDS.lat, KAABA_COORDS.lon),
        units,
      )
    : '',
)

// Heading: null = waiting, 'ask' = iOS needs a tap first, 'none' = this device gives no compass.
const heading = ref<number | null | 'ask' | 'none'>(null)
const tilted = ref(false)
const facing = ref(false)
let stopHeading: (() => void) | null = null
let noHeadingTimer: ReturnType<typeof setTimeout> | null = null

const live = computed(() => typeof heading.value === 'number')
/** Degrees to turn, positive to the right; null without a compass. */
const turn = computed(() =>
  typeof heading.value === 'number' && bearing.value !== null
    ? turnToQibla(bearing.value, heading.value)
    : null,
)
/** Where the Kaaba sits on the dial, clockwise from the top of the phone. */
const kaabaAngle = computed(() => turn.value ?? bearing.value ?? 0)
/** The dial turns against the phone so north stays north. */
const dialAngle = computed(() => (typeof heading.value === 'number' ? -heading.value : 0))

watch(turn, (now) => {
  facing.value = now !== null && isFacing(now, facing.value)
})
watch(facing, (now) => {
  if (now && 'vibrate' in navigator) navigator.vibrate(30)
})

const RING = 80
/** Arc from the top of the phone to the Kaaba: the turn still to make. */
const turnArc = computed(() => {
  const a = turn.value
  if (a === null || facing.value) return null
  const rad = (a * Math.PI) / 180
  const x = 100 + RING * Math.sin(rad)
  const y = 100 - RING * Math.cos(rad)
  return `M 100 ${100 - RING} A ${RING} ${RING} 0 0 ${a > 0 ? 1 : 0} ${x.toFixed(2)} ${y.toFixed(2)}`
})

function onReading(reading: CompassReading): void {
  if (noHeadingTimer) {
    clearTimeout(noHeadingTimer)
    noHeadingTimer = null
  }
  heading.value = smoothHeading(
    typeof heading.value === 'number' ? heading.value : null,
    reading.heading,
  )
  tilted.value = reading.tilt > MAX_TILT_DEG
}

function startCompass(): void {
  heading.value = null
  stopHeading?.()
  stopHeading = watchHeading(onReading)
  noHeadingTimer = setTimeout(() => {
    if (heading.value === null) heading.value = 'none'
  }, 2500)
}

async function enableCompass(): Promise<void> {
  if (await requestCompassPermission()) startCompass()
  else heading.value = 'none'
}

async function useMyLocation(): Promise<void> {
  locating.value = true
  locationError.value = null
  const result = await getLocation()
  locating.value = false
  if (result.ok) {
    fix.value = result.fix
    citySheetOpen.value = false
  } else {
    locationError.value = result.reason
  }
}

function pickCity(city: CityPreset): void {
  fix.value = null
  pickedCity.value = city
}

onMounted(() => {
  if (compassNeedsPermission()) heading.value = 'ask'
  else startCompass()
})

onUnmounted(() => {
  stopHeading?.()
  if (noHeadingTimer) clearTimeout(noHeadingTimer)
})

const ticks = Array.from({ length: 72 }, (_, i) => i * 5)
const cardinals = [
  { deg: 0, key: 'N' },
  { deg: 90, key: 'E' },
  { deg: 180, key: 'S' },
  { deg: 270, key: 'W' },
] as const
</script>

<template>
  <div class="space-y-4">
    <p v-if="placeName" class="text-sm text-[var(--muted)]">
      {{ t('qibla.from', { place: placeName }) }}
    </p>

    <Card v-if="bearing === null" class="space-y-3 text-center">
      <IconCompass class="mx-auto h-8 w-8 text-[var(--accent)]" />
      <p class="text-sm text-[var(--muted)]">{{ t('qibla.needLocation') }}</p>
      <div class="flex flex-wrap justify-center gap-2">
        <Button size="sm" :disabled="locating" @click="useMyLocation">
          <IconCrosshair class="h-4 w-4" />
          {{ t('qibla.useLocation') }}
        </Button>
        <Button size="sm" variant="secondary" @click="citySheetOpen = true">
          {{ t('nearby.pickCity') }}
        </Button>
      </div>
    </Card>

    <template v-else>
      <!-- What to do now: the first thing read -->
      <section
        class="flex min-h-[84px] flex-col items-center justify-center gap-1 text-center"
        aria-live="polite"
      >
        <template v-if="heading === 'ask'">
          <Button @click="enableCompass">
            <IconCompass class="h-5 w-5" />
            {{ t('qibla.enableCompass') }}
          </Button>
          <p class="text-xs text-[var(--muted)]">{{ t('qibla.enableHint') }}</p>
        </template>
        <template v-else-if="live && tilted">
          <p class="flex items-center gap-2 text-[22px] font-bold leading-tight">
            <IconPhone class="h-6 w-6 shrink-0 text-[var(--gold)]" />
            {{ t('qibla.holdFlat') }}
          </p>
          <p class="text-sm text-[var(--muted)]">{{ t('qibla.holdFlatHint') }}</p>
        </template>
        <template v-else-if="facing">
          <p
            class="flex items-center gap-2 text-[22px] font-bold leading-tight text-[var(--accent)]"
          >
            <IconCheck class="h-6 w-6 shrink-0" />
            {{ t('qibla.aligned') }}
          </p>
          <p class="text-sm text-[var(--muted)]">{{ t('qibla.alignedHint') }}</p>
        </template>
        <template v-else-if="live && turn !== null">
          <p class="flex items-center gap-2 text-[22px] font-bold leading-tight tabular-nums">
            <IconTurnRight v-if="turn > 0" class="h-6 w-6 shrink-0 text-[var(--accent)]" />
            <IconTurnLeft v-else class="h-6 w-6 shrink-0 text-[var(--accent)]" />
            {{
              turn > 0
                ? t('qibla.turnRight', { deg: Math.round(Math.abs(turn)) })
                : t('qibla.turnLeft', { deg: Math.round(Math.abs(turn)) })
            }}
          </p>
          <p class="text-sm text-[var(--muted)]">{{ t('qibla.turnHint') }}</p>
        </template>
        <template v-else-if="heading === 'none'">
          <p class="text-[22px] font-bold leading-tight">
            {{ t('qibla.faceStatic', { deg: Math.round(bearing), point }) }}
          </p>
          <p class="text-sm text-[var(--muted)]">{{ t('qibla.noCompass') }}</p>
        </template>
        <p v-else class="flex items-center gap-2 text-base font-semibold text-[var(--muted)]">
          <IconSpinner class="h-4 w-4 animate-spin motion-reduce:animate-none" />
          {{ t('qibla.waiting') }}
        </p>
      </section>

      <!-- Compass: the top of the phone is the top of the dial -->
      <div class="relative mx-auto aspect-square w-full max-w-[300px]">
        <div
          class="absolute inset-0 rounded-full border-[3px] transition-colors duration-200"
          :class="
            facing
              ? 'border-[var(--accent)] bg-[var(--accent-soft)]'
              : 'border-[var(--hairline)] bg-[var(--surface)]'
          "
        />
        <svg
          viewBox="0 0 200 200"
          class="absolute inset-0 h-full w-full overflow-visible"
          role="img"
          :aria-label="t('qibla.dialLabel', { deg: Math.round(bearing) })"
        >
          <!-- Dial: turns so north stays north -->
          <g :transform="`rotate(${dialAngle} 100 100)`">
            <line
              v-for="d in ticks"
              :key="d"
              x1="100"
              :y1="d % 30 === 0 ? 9 : 11"
              x2="100"
              y2="16"
              :stroke="d % 30 === 0 ? 'var(--text)' : 'var(--muted)'"
              :stroke-width="d % 30 === 0 ? 1.6 : 0.8"
              stroke-linecap="round"
              :opacity="d % 30 === 0 ? 0.9 : 0.5"
              :transform="`rotate(${d} 100 100)`"
            />
            <text
              v-for="c in cardinals"
              :key="c.key"
              x="100"
              y="31"
              text-anchor="middle"
              dominant-baseline="middle"
              font-size="11"
              font-weight="700"
              :fill="c.key === 'N' ? 'var(--danger)' : 'var(--muted)'"
              :transform="`rotate(${c.deg} 100 100) rotate(${-c.deg - dialAngle} 100 31)`"
            >
              {{ t(`qibla.dial${c.key}`) }}
            </text>
          </g>

          <!-- Where the phone points -->
          <line
            x1="100"
            y1="100"
            x2="100"
            :y2="100 - RING"
            stroke="var(--muted)"
            stroke-width="1.5"
            stroke-dasharray="2 4"
            stroke-linecap="round"
            :opacity="live ? 0.8 : 0"
          />
          <path
            d="M 100 -2 L 107 -13 L 93 -13 Z"
            :fill="facing ? 'var(--accent)' : 'var(--text)'"
            stroke-linejoin="round"
          />

          <!-- The turn still to make -->
          <path
            v-if="turnArc"
            :d="turnArc"
            fill="none"
            stroke="var(--accent)"
            stroke-width="5"
            stroke-linecap="round"
            opacity="0.35"
          />

          <!-- Qibla line and Kaaba -->
          <g :transform="`rotate(${kaabaAngle} 100 100)`">
            <line
              x1="100"
              y1="100"
              x2="100"
              y2="62"
              stroke="var(--accent)"
              stroke-width="3.5"
              stroke-linecap="round"
            />
            <g :transform="`translate(100 50) rotate(${-kaabaAngle})`">
              <rect
                x="-11"
                y="-11"
                width="22"
                height="22"
                rx="3.5"
                fill="#1b1f1d"
                :stroke="facing ? 'var(--accent)' : 'var(--muted)'"
                :stroke-width="facing ? 2 : 1"
              />
              <rect x="-11" y="-5.5" width="22" height="3.5" fill="var(--gold)" />
            </g>
          </g>
          <circle cx="100" cy="100" r="5" fill="var(--accent)" />
        </svg>
      </div>

      <Card class="space-y-3">
        <div class="flex items-center justify-between gap-3 text-sm">
          <span class="text-[var(--muted)]">{{ t('qibla.direction') }}</span>
          <span class="text-end font-bold tabular-nums">
            {{ t('qibla.directionValue', { deg: Math.round(bearing), point }) }}
          </span>
        </div>
        <div class="flex items-center justify-between gap-3 text-sm">
          <span class="text-[var(--muted)]">{{ t('qibla.distance') }}</span>
          <span class="font-bold tabular-nums">{{ distance }}</span>
        </div>
        <div v-if="fix" class="flex items-center gap-2 text-sm font-semibold text-[var(--accent)]">
          <IconPin class="h-4 w-4 shrink-0" />
          {{ t('qibla.usingLocation') }}
        </div>
        <template v-else>
          <p class="text-xs text-[var(--muted)]">{{ t('qibla.cityNote', { place: placeName }) }}</p>
          <div class="grid grid-cols-2 gap-2">
            <Button variant="secondary" size="sm" :disabled="locating" @click="useMyLocation">
              <IconSpinner
                v-if="locating"
                class="h-4 w-4 animate-spin motion-reduce:animate-none"
              />
              <IconCrosshair v-else class="h-4 w-4" />
              {{ t('qibla.useLocation') }}
            </Button>
            <Button variant="secondary" size="sm" @click="citySheetOpen = true">
              {{ t('nearby.pickCity') }}
            </Button>
          </div>
        </template>
      </Card>

      <Card class="space-y-2.5">
        <p class="text-sm font-bold">{{ t('qibla.tipsTitle') }}</p>
        <ul class="space-y-2.5 text-[13px] leading-snug text-[var(--muted)]">
          <li class="flex gap-2.5">
            <IconPhone class="mt-px h-4 w-4 shrink-0 text-[var(--text)]" />
            {{ t('qibla.tipFlat') }}
          </li>
          <li class="flex gap-2.5">
            <IconMagnet class="mt-px h-4 w-4 shrink-0 text-[var(--text)]" />
            {{ t('qibla.tipMetal') }}
          </li>
          <li class="flex gap-2.5">
            <IconFigureEight class="mt-px h-4 w-4 shrink-0 text-[var(--text)]" />
            {{ t('qibla.tipCalibrate') }}
          </li>
        </ul>
      </Card>
    </template>

    <p v-if="locationError" class="text-center text-xs text-[var(--muted)]">
      {{ locationError === 'denied' ? t('qibla.locationDenied') : t('qibla.locationUnavailable') }}
    </p>

    <CityPickerSheet
      v-model:open="citySheetOpen"
      :selected-label="placeName || undefined"
      :locating="locating"
      @select="pickCity"
      @use-location="useMyLocation"
    />
  </div>
</template>
