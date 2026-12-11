<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import IconArrowSquareOut from '~icons/ph/arrow-square-out'
import IconCaretDown from '~icons/ph/caret-down'
import IconCrosshair from '~icons/ph/crosshair'
import IconMapPin from '~icons/ph/map-pin'
import type { CityPreset } from '@shared/cities'
import type { NearbyMosqueItem } from '@shared/types'
import CityPickerSheet from '@/components/iftar/CityPickerSheet.vue'
import QiblaCard from '@/components/prayer/QiblaCard.vue'
import Button from '@/components/ui/Button.vue'
import Card from '@/components/ui/Card.vue'
import Skeleton from '@/components/ui/Skeleton.vue'
import { ApiClientError, apiRequest } from '@/lib/api'
import { useSessionStore } from '@/stores/session'

const { t } = useI18n()
const session = useSessionStore()

const loading = ref(false)
const errorMsg = ref('')
const mosques = ref<NearbyMosqueItem[] | null>(null)
const citySheetOpen = ref(false)
const activeCoords = ref<{ lat: number; lon: number } | null>(
  session.settings?.prayerLat != null && session.settings?.prayerLon != null
    ? { lat: session.settings.prayerLat, lon: session.settings.prayerLon }
    : null,
)
const activeLabel = ref(session.settings?.prayerCity ?? '')

async function fetchMosques(lat: number, lon: number, label = ''): Promise<void> {
  loading.value = true
  errorMsg.value = ''
  activeCoords.value = { lat, lon }
  activeLabel.value = label
  try {
    const qs = new URLSearchParams({ lat: String(lat), lon: String(lon) })
    const res = await apiRequest<{ mosques: NearbyMosqueItem[] }>(`/places/mosques?${qs}`)
    mosques.value = res.mosques
  } catch (err) {
    errorMsg.value = err instanceof ApiClientError ? err.message : t('places.busyError')
    mosques.value = null
  } finally {
    loading.value = false
  }
}

async function useMyLocation(): Promise<void> {
  if (!('geolocation' in navigator)) {
    errorMsg.value = t('prayer.locationError')
    return
  }
  loading.value = true
  errorMsg.value = ''
  navigator.geolocation.getCurrentPosition(
    (pos) => {
      citySheetOpen.value = false
      void fetchMosques(pos.coords.latitude, pos.coords.longitude, t('places.currentLocation'))
    },
    () => {
      loading.value = false
      errorMsg.value = t('prayer.locationError')
    },
    { enableHighAccuracy: false, timeout: 8000, maximumAge: 300_000 },
  )
}

function handlePickCity(city: CityPreset): void {
  void fetchMosques(city.lat, city.lon, city.name)
}

function mapsHref(m: NearbyMosqueItem): string {
  return `https://www.openstreetmap.org/?mlat=${m.lat}&mlon=${m.lon}#map=17/${m.lat}/${m.lon}`
}

onMounted(() => {
  if (session.settings?.prayerLat != null && session.settings?.prayerLon != null) {
    void fetchMosques(
      session.settings.prayerLat,
      session.settings.prayerLon,
      session.settings.prayerCity ?? '',
    )
  }
})
</script>

<template>
  <div class="space-y-4">
    <QiblaCard
      :lat="activeCoords?.lat ?? null"
      :lon="activeCoords?.lon ?? null"
      :city="activeLabel"
    />

    <Card class="space-y-3">
      <div class="flex flex-wrap items-center justify-between gap-2">
        <div class="min-w-0">
          <h2 class="text-base font-bold text-[var(--text)]">{{ t('places.mosquesTitle') }}</h2>
          <p class="min-h-[16px] truncate text-xs text-[var(--muted)]">
            {{ activeLabel || '\u00A0' }}
          </p>
        </div>
        <div class="flex flex-wrap items-center gap-2">
          <button
            type="button"
            class="press-row inline-flex min-h-[44px] max-w-[180px] items-center gap-1.5 rounded-[12px] border border-[var(--hairline)] bg-[var(--bg)] px-3 text-xs font-semibold text-[var(--text)]"
            @click="citySheetOpen = true"
          >
            <IconMapPin class="h-4 w-4 shrink-0 text-[var(--accent)]" />
            <span class="truncate">{{ activeLabel || t('iftar.nearby.pickCityInstead') }}</span>
            <IconCaretDown class="h-3.5 w-3.5 shrink-0 text-[var(--muted)]" />
          </button>
          <Button size="sm" :disabled="loading" @click="useMyLocation">
            <IconCrosshair class="h-4 w-4" />
            <span>{{ t('places.useLocation') }}</span>
          </Button>
        </div>
      </div>
    </Card>

    <div v-if="loading" class="space-y-2.5">
      <Skeleton v-for="i in 3" :key="i" class="h-20 w-full rounded-[16px]" />
    </div>

    <Card v-else-if="errorMsg" class="py-5 text-center space-y-2">
      <p class="text-sm font-medium text-[var(--danger)]">{{ errorMsg }}</p>
    </Card>

    <Card v-else-if="mosques && mosques.length === 0" class="py-6 text-center">
      <p class="text-sm text-[var(--muted)]">{{ t('places.emptyMosques') }}</p>
    </Card>

    <div v-else-if="mosques" class="space-y-2.5">
      <Card v-for="m in mosques" :key="m.id" class="flex items-center justify-between gap-3">
        <div class="min-w-0 space-y-0.5">
          <div class="flex items-center gap-1.5">
            <IconMapPin class="h-4 w-4 shrink-0 text-[var(--accent)]" />
            <p class="truncate text-sm font-bold text-[var(--text)]">{{ m.name }}</p>
          </div>
          <p v-if="m.address" class="truncate text-xs text-[var(--muted)]">{{ m.address }}</p>
          <p class="text-xs font-medium text-[var(--accent)] tabular-nums">
            {{ t('places.distanceKm', { km: m.distanceKm }) }}
          </p>
        </div>

        <a
          :href="mapsHref(m)"
          target="_blank"
          rel="noopener noreferrer"
          class="inline-flex min-h-[44px] shrink-0 items-center gap-1 rounded-[12px] border border-[var(--hairline)] bg-[var(--bg)] px-3 text-xs font-semibold text-[var(--text)] hover:border-[var(--accent)]"
        >
          <span>{{ t('places.openMaps') }}</span>
          <IconArrowSquareOut class="h-3.5 w-3.5" />
        </a>
      </Card>

      <p class="text-center text-[11px] text-[var(--muted)]">{{ t('places.osmAttribution') }}</p>
    </div>

    <CityPickerSheet
      v-model:open="citySheetOpen"
      :selected-label="activeLabel || undefined"
      :locating="loading"
      :location-error="errorMsg"
      @select="handlePickCity"
      @use-location="useMyLocation"
    />
  </div>
</template>
