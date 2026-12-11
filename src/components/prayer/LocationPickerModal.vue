<script setup lang="ts">
import { computed, defineAsyncComponent, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import IconMapPin from '~icons/ph/map-pin'
import IconNavigationArrow from '~icons/ph/navigation-arrow'
import { CITIES, type CityPreset } from '@shared/cities'
import { roundCoord2 } from '@shared/prayer'
import Button from '@/components/ui/Button.vue'
import Dialog from '@/components/ui/Dialog.vue'
import { useSessionStore } from '@/stores/session'

const LazyMapPicker = defineAsyncComponent(() => import('@/components/MapPicker.vue'))

interface Props {
  open: boolean
}

const props = defineProps<Props>()
const emit = defineEmits<{
  'update:open': [value: boolean]
}>()

const { t } = useI18n()
const session = useSessionStore()

const search = ref('')
const locating = ref(false)
const geoError = ref<string | null>(null)
const showMap = ref(false)
const pinLat = ref(session.settings?.prayerLat ?? 9.03)
const pinLon = ref(session.settings?.prayerLon ?? 38.74)
const latInput = ref(String(pinLat.value))
const lonInput = ref(String(pinLon.value))

const filteredCities = computed(() => {
  const q = search.value.trim().toLowerCase()
  if (!q) return CITIES
  return CITIES.filter(
    (c) => c.name.toLowerCase().includes(q) || c.country.toLowerCase().includes(q),
  )
})

async function saveLocation(lat: number, lon: number, city: string | null): Promise<void> {
  await session.updateSettings({
    prayer_lat: roundCoord2(lat),
    prayer_lon: roundCoord2(lon),
    prayer_city: city,
  })
  emit('update:open', false)
}

function handleUseMyLocation(): void {
  if (typeof navigator === 'undefined' || !navigator.geolocation) {
    geoError.value = t('prayer.locationUnsupported')
    return
  }
  locating.value = true
  geoError.value = null
  navigator.geolocation.getCurrentPosition(
    (pos) => {
      locating.value = false
      void saveLocation(pos.coords.latitude, pos.coords.longitude, null)
    },
    () => {
      locating.value = false
      geoError.value = t('prayer.locationDenied')
    },
    { enableHighAccuracy: false, timeout: 10_000, maximumAge: 300_000 },
  )
}

function selectCity(city: CityPreset): void {
  void saveLocation(city.lat, city.lon, city.name)
}

function handleMapUpdate(coords: { lat: number; lon: number }): void {
  pinLat.value = roundCoord2(coords.lat)
  pinLon.value = roundCoord2(coords.lon)
  latInput.value = String(pinLat.value)
  lonInput.value = String(pinLon.value)
}

function handleSaveCoordinates(): void {
  const lat = Number(latInput.value)
  const lon = Number(lonInput.value)
  if (
    !Number.isFinite(lat) ||
    !Number.isFinite(lon) ||
    lat < -90 ||
    lat > 90 ||
    lon < -180 ||
    lon > 180
  ) {
    return
  }
  void saveLocation(lat, lon, null)
}
</script>

<template>
  <Dialog
    :open="props.open"
    :sheet="true"
    :title="t('prayer.setLocation')"
    :description="t('prayer.setLocationHint')"
    @update:open="emit('update:open', $event)"
  >
    <div class="space-y-4">
      <div class="flex flex-wrap gap-2">
        <Button size="sm" :disabled="locating" @click="handleUseMyLocation">
          <IconNavigationArrow class="h-4 w-4" />
          <span>{{ locating ? t('prayer.locating') : t('prayer.useMyLocation') }}</span>
        </Button>
        <Button variant="secondary" size="sm" @click="showMap = !showMap">
          <IconMapPin class="h-4 w-4" />
          <span>{{ t('prayer.mapPin') }}</span>
        </Button>
      </div>

      <p
        v-if="geoError"
        class="rounded-[12px] bg-[var(--sand)] px-3 py-2 text-xs text-[var(--danger)]"
      >
        {{ geoError }}
      </p>

      <div v-if="showMap" class="space-y-2">
        <LazyMapPicker :lat="pinLat" :lon="pinLon" @update:coords="handleMapUpdate" />
        <div class="grid grid-cols-2 gap-2">
          <label class="space-y-1 text-xs font-medium text-[var(--muted)]">
            <span>{{ t('prayer.latitude') }}</span>
            <input
              v-model="latInput"
              type="number"
              inputmode="decimal"
              step="0.01"
              class="min-h-[44px] w-full rounded-[12px] border border-[var(--hairline)] bg-[var(--bg)] px-3 text-base text-[var(--text)] tabular-nums"
            />
          </label>
          <label class="space-y-1 text-xs font-medium text-[var(--muted)]">
            <span>{{ t('prayer.longitude') }}</span>
            <input
              v-model="lonInput"
              type="number"
              inputmode="decimal"
              step="0.01"
              class="min-h-[44px] w-full rounded-[12px] border border-[var(--hairline)] bg-[var(--bg)] px-3 text-base text-[var(--text)] tabular-nums"
            />
          </label>
        </div>
        <Button block size="sm" @click="handleSaveCoordinates">
          {{ t('prayer.saveCoordinates') }}
        </Button>
      </div>

      <div class="space-y-2">
        <input
          v-model="search"
          type="search"
          enterkeyhint="search"
          autocorrect="off"
          :placeholder="t('prayer.searchCity')"
          :aria-label="t('prayer.searchCity')"
          class="min-h-[44px] w-full rounded-[12px] border border-[var(--hairline)] bg-[var(--bg)] px-3 text-base text-[var(--text)]"
        />

        <div class="max-h-56 space-y-1 overflow-y-auto overscroll-contain">
          <button
            v-for="city in filteredCities"
            :key="city.id"
            type="button"
            class="flex min-h-[44px] w-full items-center justify-between rounded-[12px] px-3 py-2 text-start text-sm font-medium hover:bg-[var(--bg)]"
            @click="selectCity(city)"
          >
            <span>{{ city.name }}</span>
            <span class="text-xs text-[var(--muted)]">{{ city.country }}</span>
          </button>
        </div>
      </div>
    </div>
  </Dialog>
</template>
