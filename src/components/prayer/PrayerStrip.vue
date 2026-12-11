<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import IconCompass from '~icons/ph/compass'
import IconMapPin from '~icons/ph/map-pin'
import {
  computePrayerTimes,
  computeQiblaBearing,
  formatCountdown,
  formatPrayerClock,
  getNextPrayer,
  type PrayerName,
} from '@shared/prayer'
import LocationPickerModal from '@/components/prayer/LocationPickerModal.vue'
import QiblaCard from '@/components/prayer/QiblaCard.vue'
import Button from '@/components/ui/Button.vue'
import Card from '@/components/ui/Card.vue'
import Dialog from '@/components/ui/Dialog.vue'
import { useSessionStore } from '@/stores/session'

const { t } = useI18n()
const session = useSessionStore()

const pickerOpen = ref(false)
const qiblaOpen = ref(false)
const now = ref(new Date())
let timer: ReturnType<typeof setInterval> | null = null

onMounted(() => {
  timer = setInterval(() => {
    now.value = new Date()
  }, 30_000)
})

onUnmounted(() => {
  if (timer) clearInterval(timer)
})

const hasLocation = computed(
  () =>
    session.settings?.prayerLat !== null &&
    session.settings?.prayerLat !== undefined &&
    session.settings?.prayerLon !== null &&
    session.settings?.prayerLon !== undefined,
)

const prayerOpts = computed(() => {
  if (!hasLocation.value || !session.settings || !session.dates) return null
  return {
    lat: session.settings.prayerLat!,
    lon: session.settings.prayerLon!,
    localDate: session.dates.localDate,
    method: session.settings.prayerMethod,
    asrMethod: session.settings.asrMethod,
  }
})

const times = computed(() => (prayerOpts.value ? computePrayerTimes(prayerOpts.value) : null))
const nextPrayer = computed(() =>
  prayerOpts.value ? getNextPrayer(prayerOpts.value, now.value) : null,
)

const countdownText = computed(() => {
  if (!nextPrayer.value) return ''
  const { hours, minutes } = formatCountdown(nextPrayer.value.remainingMs)
  if (hours > 0) return `${hours}h ${minutes}m`
  return `${minutes}m`
})

const prayerRows = computed(() => {
  if (!times.value || !session.user) return []
  const tz = session.user.tz
  const names: PrayerName[] = ['fajr', 'dhuhr', 'asr', 'maghrib', 'isha']
  return names.map((name) => ({
    name,
    label: t(`prayer.names.${name}`),
    clock: formatPrayerClock(times.value![name], tz),
    isNext: nextPrayer.value?.name === name,
  }))
})

const qiblaDeg = computed(() =>
  hasLocation.value
    ? Math.round(computeQiblaBearing(session.settings!.prayerLat!, session.settings!.prayerLon!))
    : null,
)

const locationSummary = computed(() => {
  if (!session.settings) return ''
  if (session.settings.prayerCity) return session.settings.prayerCity
  if (hasLocation.value) {
    return `${session.settings.prayerLat?.toFixed(2)}, ${session.settings.prayerLon?.toFixed(2)}`
  }
  return ''
})
</script>

<template>
  <Card class="space-y-3">
    <template v-if="!hasLocation">
      <div class="flex items-center justify-between gap-3">
        <div class="min-w-0">
          <h2 class="text-sm font-bold">{{ t('prayer.title') }}</h2>
          <p class="mt-0.5 text-xs text-[var(--muted)]">{{ t('prayer.setLocationHint') }}</p>
        </div>
        <Button size="sm" class="shrink-0" @click="pickerOpen = true">
          <IconMapPin class="h-4 w-4" />
          <span>{{ t('prayer.setLocation') }}</span>
        </Button>
      </div>
    </template>

    <template v-else>
      <div class="flex items-center justify-between gap-2">
        <div class="min-w-0">
          <p class="text-sm font-bold text-[var(--text)]">
            {{
              t('prayer.nextIn', {
                prayer: nextPrayer ? t(`prayer.names.${nextPrayer.name}`) : '',
                time: countdownText,
              })
            }}
          </p>
          <p v-if="locationSummary" class="text-xs text-[var(--muted)]">{{ locationSummary }}</p>
        </div>
        <div class="flex shrink-0 items-center gap-1.5">
          <button
            v-if="qiblaDeg !== null"
            type="button"
            class="inline-flex min-h-[44px] items-center gap-1 rounded-full border border-[var(--hairline)] px-3 py-1.5 text-xs font-semibold text-[var(--text)] hover:bg-[var(--bg)]"
            @click="qiblaOpen = true"
          >
            <IconCompass class="h-3.5 w-3.5 text-[var(--accent)]" />
            <span dir="ltr">{{ `${qiblaDeg}°` }}</span>
          </button>
          <button
            type="button"
            class="min-h-[44px] rounded-full border border-[var(--hairline)] px-3.5 py-1.5 text-xs font-semibold text-[var(--text)] hover:bg-[var(--bg)]"
            @click="pickerOpen = true"
          >
            {{ t('prayer.changeLocation') }}
          </button>
        </div>
      </div>

      <div class="grid grid-cols-5 gap-1">
        <div
          v-for="row in prayerRows"
          :key="row.name"
          class="flex flex-col items-center rounded-[12px] border px-1 py-2 text-center"
          :class="
            row.isNext
              ? 'border-[var(--accent)] bg-[var(--accent)]/12 text-[var(--text)]'
              : 'border-[var(--hairline)] bg-[var(--bg)] text-[var(--text)]'
          "
        >
          <span class="max-w-full truncate text-[11px] font-medium text-[var(--muted)]">
            {{ row.label }}
          </span>
          <span class="mt-0.5 text-xs font-bold tabular-nums">{{ row.clock }}</span>
        </div>
      </div>

      <p class="text-[11px] text-[var(--muted)]">{{ t('prayer.disclaimer') }}</p>
    </template>

    <LocationPickerModal v-model:open="pickerOpen" />
    <Dialog v-model:open="qiblaOpen" :title="t('places.qiblaTitle')">
      <QiblaCard
        :lat="session.settings?.prayerLat ?? null"
        :lon="session.settings?.prayerLon ?? null"
        :city="session.settings?.prayerCity ?? null"
      />
    </Dialog>
  </Card>
</template>
