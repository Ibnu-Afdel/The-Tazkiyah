<script setup lang="ts">
// Nearby mosques and halal food, as in the Telegram app, with the qibla one tap away.
import { computed, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'
import IconArrowUpRight from '~icons/ph/arrow-up-right'
import IconCaretDown from '~icons/ph/caret-down'
import IconCaretRight from '~icons/ph/caret-right'
import IconCompass from '~icons/ph/compass'
import IconCrosshair from '~icons/ph/crosshair-simple'
import IconForkKnife from '~icons/ph/fork-knife-fill'
import IconMagnifyingGlass from '~icons/ph/magnifying-glass'
import IconMapPin from '~icons/ph/map-pin'
import IconMosque from '~icons/ph/mosque-fill'
import type { CityPreset } from '@shared/cities'
import { computeQiblaBearing } from '@shared/prayer'
import { compassPoint, formatDistance } from '@shared/qibla'
import type {
  AllFoodResponse,
  FoodPlace,
  HalalLevel,
  PlaceRef,
  PlaceVotes,
} from '@shared/placeDetail'
import type { NearbyPlace, NearbyPlaceKind, NearbyPlacesResponse } from '@shared/types'
import CityPickerSheet from '@/components/iftar/CityPickerSheet.vue'
import PlaceSheet from '@/components/together/PlaceSheet.vue'
import Badge from '@/components/ui/Badge.vue'
import Button from '@/components/ui/Button.vue'
import Card from '@/components/ui/Card.vue'
import SegmentedTabs from '@/components/ui/SegmentedTabs.vue'
import Skeleton from '@/components/ui/Skeleton.vue'
import { apiRequest } from '@/lib/api'
import { getLocation, type GeoFix } from '@/lib/geo'
import { useSessionStore } from '@/stores/session'

const { t } = useI18n()
const router = useRouter()
const session = useSessionStore()
const units = { m: (n: string) => t('units.m', { n }), km: (n: string) => t('units.km', { n }) }

const kind = ref<NearbyPlaceKind>('mosque')
const fix = ref<GeoFix | null>(null)
const pickedCity = ref<CityPreset | null>(null)
const locating = ref(false)
const locationIssue = ref<'denied' | 'unavailable' | null>(null)
const citySheetOpen = ref(false)
const loading = ref(false)
const failed = ref(false)
const result = ref<NearbyPlacesResponse | null>(null)

const savedCity = computed(() => {
  const s = session.settings
  return s?.prayerLat != null && s.prayerLon != null
    ? { lat: s.prayerLat, lon: s.prayerLon, name: s.prayerCity ?? '' }
    : null
})
const origin = computed<GeoFix | null>(() => fix.value ?? pickedCity.value ?? savedCity.value)
const cityName = computed(() => pickedCity.value?.name ?? savedCity.value?.name ?? '')
const qibla = computed(() => {
  if (!origin.value) return null
  const deg = computeQiblaBearing(origin.value.lat, origin.value.lon)
  return t('qibla.directionValue', {
    deg: Math.round(deg),
    point: t(`qibla.point${compassPoint(deg)}`),
  })
})
const tabs = computed(() => [
  { value: 'mosque' as const, label: t('nearby.mosques') },
  { value: 'halal' as const, label: t('nearby.halal') },
])

async function search(): Promise<void> {
  if (!origin.value) return
  loading.value = true
  failed.value = false
  result.value = null
  try {
    const qs = new URLSearchParams({
      kind: kind.value,
      lat: String(origin.value.lat),
      lon: String(origin.value.lon),
    })
    result.value = await apiRequest<NearbyPlacesResponse>(`/places/nearby?${qs}`)
  } catch {
    failed.value = true
  } finally {
    loading.value = false
  }
}

async function useMyLocation(): Promise<void> {
  locating.value = true
  const res = await getLocation()
  locating.value = false
  if (res.ok) {
    fix.value = res.fix
    locationIssue.value = null
    citySheetOpen.value = false
  } else {
    locationIssue.value = res.reason
  }
}

function pickCity(city: CityPreset): void {
  fix.value = null
  pickedCity.value = city
}

const HALAL_TONE: Record<HalalLevel, 'accent' | 'gold' | 'neutral'> = {
  certified: 'accent',
  'fully-halal': 'accent',
  'partly-halal': 'gold',
  'no-meat': 'neutral',
  unknown: 'neutral',
}
/** With this many checked halal places, the "all food" search is not offered. */
const ENOUGH_HALAL = 5
const openPlace = ref<PlaceRef | null>(null)
const food = ref<FoodPlace[] | null>(null)
const foodLoading = ref(false)
const foodFailed = ref(false)

const offerAllFood = computed(
  () =>
    kind.value === 'halal' && result.value !== null && result.value.places.length < ENOUGH_HALAL,
)

function refFor(p: NearbyPlace): PlaceRef | null {
  if (p.makanId) return { source: 'makan', id: p.makanId, name: p.name, distanceKm: p.distanceKm }
  if (p.osmId) return { source: 'osm', id: p.osmId, name: p.name, distanceKm: p.distanceKm }
  return null
}

async function searchAllFood(): Promise<void> {
  if (!origin.value || foodLoading.value) return
  foodLoading.value = true
  foodFailed.value = false
  try {
    const qs = new URLSearchParams({ lat: String(origin.value.lat), lon: String(origin.value.lon) })
    food.value = (await apiRequest<AllFoodResponse>(`/places/food?${qs}`)).places
  } catch {
    foodFailed.value = true
  } finally {
    foodLoading.value = false
  }
}

function onVoted(osmId: string, votes: PlaceVotes): void {
  if (!food.value) return
  food.value = food.value.map((p) => (p.osmId === osmId ? { ...p, votes } : p))
}

function mapsHref(p: NearbyPlace): string {
  return `https://www.google.com/maps/search/?api=1&query=${p.lat},${p.lon}`
}

watch([kind, origin], () => {
  food.value = null
  void search()
})
onMounted(search)
</script>

<template>
  <div class="space-y-4">
    <button
      type="button"
      class="press-row flex w-full items-center gap-3 rounded-[var(--radius-card)] border border-[var(--hairline)] bg-[var(--surface)] p-3.5 text-start"
      @click="router.push('/qibla')"
    >
      <span
        class="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[var(--accent-soft)]"
      >
        <IconCompass class="h-6 w-6 text-[var(--accent)]" />
      </span>
      <span class="min-w-0 flex-1">
        <span class="block text-sm font-bold text-[var(--text)]">{{ t('qibla.title') }}</span>
        <span class="block truncate text-xs text-[var(--muted)] tabular-nums">
          {{ qibla ?? t('qibla.needLocation') }}
        </span>
      </span>
      <span class="shrink-0 text-xs font-semibold text-[var(--accent)]">
        {{ t('qibla.openCompass') }}
      </span>
      <IconCaretRight class="h-4 w-4 shrink-0 text-[var(--muted)] rtl:-scale-x-100" />
    </button>

    <SegmentedTabs v-model="kind" :options="tabs" />

    <div class="flex items-center justify-between gap-2">
      <p class="min-w-0 text-xs text-[var(--muted)]">
        {{
          fix
            ? t('nearby.fromYou')
            : origin
              ? t('nearby.fromCity', { city: cityName })
              : t('qibla.needLocation')
        }}
      </p>
      <div class="flex shrink-0 items-center gap-1.5">
        <button
          type="button"
          class="press-row inline-flex min-h-[40px] max-w-[150px] items-center gap-1 rounded-full border border-[var(--hairline)] bg-[var(--bg)] px-3 text-xs font-semibold text-[var(--text)]"
          @click="citySheetOpen = true"
        >
          <IconMapPin class="h-3.5 w-3.5 shrink-0 text-[var(--accent)]" />
          <span class="truncate">{{
            fix ? t('places.currentLocation') : cityName || t('nearby.pickCity')
          }}</span>
          <IconCaretDown class="h-3 w-3 shrink-0 text-[var(--muted)]" />
        </button>
        <button
          v-if="!fix"
          type="button"
          class="press-row inline-flex h-10 w-10 items-center justify-center rounded-full border border-[var(--hairline)] bg-[var(--bg)] text-[var(--accent)] disabled:opacity-50"
          :aria-label="t('qibla.useLocation')"
          :disabled="locating"
          @click="useMyLocation"
        >
          <IconCrosshair class="h-4 w-4" />
        </button>
      </div>
    </div>

    <p v-if="locationIssue" class="text-xs text-[var(--muted)]">
      {{ locationIssue === 'denied' ? t('qibla.locationDenied') : t('qibla.locationUnavailable') }}
    </p>

    <div v-if="loading" class="space-y-2">
      <Skeleton v-for="i in 4" :key="i" class="h-[68px] w-full rounded-[var(--radius-card)]" />
    </div>

    <Card v-else-if="failed" class="space-y-3 text-center">
      <p class="text-sm text-[var(--muted)]">{{ t('nearby.busy') }}</p>
      <Button variant="secondary" @click="search">{{ t('app.retry') }}</Button>
    </Card>

    <template v-else-if="result">
      <Card v-if="result.places.length === 0" class="space-y-3 text-center">
        <p class="text-sm font-semibold">
          {{ kind === 'halal' ? t('nearby.noneHalal') : t('nearby.noneMosque') }}
        </p>
        <template v-if="kind === 'halal'">
          <p class="text-xs text-[var(--muted)]">{{ t('nearby.noneHalalHint') }}</p>
          <a
            v-if="result.suggestUrl"
            :href="result.suggestUrl"
            target="_blank"
            rel="noopener noreferrer"
            class="press-row inline-flex min-h-[44px] items-center rounded-[var(--radius-button)] border border-[var(--hairline)] px-3.5 text-sm font-semibold text-[var(--text)]"
          >
            {{ t('nearby.suggestPlace') }}
          </a>
        </template>
      </Card>

      <ul v-else class="space-y-2">
        <li v-for="p in result.places" :key="`${p.lat},${p.lon}`">
          <button
            v-if="refFor(p)"
            type="button"
            class="press-row flex w-full items-center gap-3 rounded-[var(--radius-card)] border border-[var(--hairline)] bg-[var(--surface)] p-3 text-start"
            @click="openPlace = refFor(p)"
          >
            <span
              class="flex h-10 w-10 shrink-0 items-center justify-center rounded-full"
              :class="kind === 'halal' ? 'bg-[var(--sand)]' : 'bg-[var(--accent-soft)]'"
            >
              <IconForkKnife v-if="kind === 'halal'" class="h-5 w-5 text-[var(--gold)]" />
              <IconMosque v-else class="h-5 w-5 text-[var(--accent)]" />
            </span>
            <span class="min-w-0 flex-1">
              <span dir="auto" class="block truncate text-sm font-semibold text-[var(--text)]">
                {{ p.name }}
                <span v-if="p.verified" class="text-xs font-semibold text-[var(--accent)]">
                  {{ t('nearby.verified') }}
                </span>
              </span>
              <span v-if="p.address" class="block truncate text-xs text-[var(--muted)]">
                {{ p.address }}
              </span>
              <Badge v-if="p.halalLevel" :tone="HALAL_TONE[p.halalLevel]" class="mt-1">
                {{ t(`nearby.halalLevel.${p.halalLevel}`) }}
              </Badge>
            </span>
            <span class="shrink-0 text-xs font-semibold tabular-nums text-[var(--muted)]">
              {{ formatDistance(p.distanceKm, units) }}
            </span>
            <IconCaretRight class="h-4 w-4 shrink-0 text-[var(--muted)] rtl:-scale-x-100" />
          </button>
          <a
            v-else
            :href="mapsHref(p)"
            target="_blank"
            rel="noopener noreferrer"
            class="press-row flex w-full items-center gap-3 rounded-[var(--radius-card)] border border-[var(--hairline)] bg-[var(--surface)] p-3"
          >
            <span
              class="flex h-10 w-10 shrink-0 items-center justify-center rounded-full"
              :class="kind === 'halal' ? 'bg-[var(--sand)]' : 'bg-[var(--accent-soft)]'"
            >
              <IconForkKnife v-if="kind === 'halal'" class="h-5 w-5 text-[var(--gold)]" />
              <IconMosque v-else class="h-5 w-5 text-[var(--accent)]" />
            </span>
            <span class="min-w-0 flex-1">
              <span dir="auto" class="block truncate text-sm font-semibold text-[var(--text)]">
                {{ p.name }}
                <span v-if="p.verified" class="text-xs font-semibold text-[var(--accent)]">
                  {{ t('nearby.verified') }}
                </span>
              </span>
              <span v-if="p.address" class="block truncate text-xs text-[var(--muted)]">
                {{ p.address }}
              </span>
              <Badge v-if="p.halalLevel" :tone="HALAL_TONE[p.halalLevel]" class="mt-1">
                {{ t(`nearby.halalLevel.${p.halalLevel}`) }}
              </Badge>
            </span>
            <span class="shrink-0 text-xs font-semibold tabular-nums text-[var(--muted)]">
              {{ formatDistance(p.distanceKm, units) }}
            </span>
            <IconArrowUpRight class="h-4 w-4 shrink-0 text-[var(--muted)] rtl:-scale-x-100" />
          </a>
        </li>
      </ul>

      <div v-if="result.places.length > 0" class="space-y-0.5 text-[11px] text-[var(--muted)]">
        <p v-if="result.places.some((p) => p.source === 'makan')">{{ t('nearby.sourceMakan') }}</p>
        <p v-if="result.places.some((p) => p.source === 'osm')">{{ t('nearby.sourceOsm') }}</p>
      </div>

      <!-- Fewer than five checked halal places: every food place nearby, for people to check -->
      <section v-if="offerAllFood" class="space-y-3 pt-1">
        <Card v-if="food === null" class="space-y-3">
          <div class="flex items-start gap-3">
            <span
              class="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[var(--sand)]"
            >
              <IconMagnifyingGlass class="h-5 w-5 text-[var(--gold)]" />
            </span>
            <div class="min-w-0 space-y-1">
              <p class="text-sm font-semibold text-[var(--text)]">{{ t('nearby.allFoodTitle') }}</p>
              <p class="text-xs text-[var(--muted)]">{{ t('nearby.allFoodNote') }}</p>
            </div>
          </div>
          <Button block :disabled="foodLoading" @click="searchAllFood">
            {{ t('nearby.allFoodButton') }}
          </Button>
          <p v-if="foodFailed" class="text-center text-xs text-[var(--muted)]">
            {{ t('nearby.busy') }}
          </p>
        </Card>

        <template v-else>
          <div class="space-y-1">
            <h3 class="text-sm font-semibold text-[var(--text)]">{{ t('nearby.allFoodTitle') }}</h3>
            <p class="text-xs text-[var(--muted)]">{{ t('nearby.allFoodNote') }}</p>
          </div>
          <p v-if="food.length === 0" class="text-sm text-[var(--muted)]">
            {{ t('nearby.noFood') }}
          </p>
          <ul v-else class="space-y-2">
            <li v-for="f in food" :key="f.osmId">
              <button
                type="button"
                class="press-row flex w-full items-center gap-3 rounded-[var(--radius-card)] border border-[var(--hairline)] bg-[var(--surface)] p-3 text-start"
                @click="
                  openPlace = { source: 'osm', id: f.osmId, name: f.name, distanceKm: f.distanceKm }
                "
              >
                <span
                  class="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[var(--surface-2)]"
                >
                  <IconForkKnife class="h-5 w-5 text-[var(--muted)]" />
                </span>
                <span class="min-w-0 flex-1">
                  <span dir="auto" class="block truncate text-sm font-semibold text-[var(--text)]">
                    {{ f.name }}
                  </span>
                  <span
                    v-if="f.cuisine || f.address"
                    class="block truncate text-xs text-[var(--muted)]"
                  >
                    {{ [f.cuisine, f.address].filter(Boolean).join(' · ') }}
                  </span>
                  <span class="mt-0.5 block text-xs font-semibold">
                    <span v-if="f.votes.halal > 0" class="text-[var(--accent)]">
                      {{ t('nearby.saysHalal', { n: f.votes.halal }) }}
                    </span>
                    <span
                      v-if="f.votes.halal > 0 && f.votes.notHalal > 0"
                      class="text-[var(--muted)]"
                    >
                      ·
                    </span>
                    <span v-if="f.votes.notHalal > 0" class="text-[var(--danger)]">
                      {{ t('nearby.saysNotHalal', { n: f.votes.notHalal }) }}
                    </span>
                    <span
                      v-if="f.votes.halal === 0 && f.votes.notHalal === 0"
                      class="font-medium text-[var(--muted)]"
                    >
                      {{ t('place.notChecked') }}
                    </span>
                  </span>
                </span>
                <span class="shrink-0 text-xs font-semibold tabular-nums text-[var(--muted)]">
                  {{ formatDistance(f.distanceKm, units) }}
                </span>
                <IconCaretRight class="h-4 w-4 shrink-0 text-[var(--muted)] rtl:-scale-x-100" />
              </button>
            </li>
          </ul>
          <p class="text-[11px] text-[var(--muted)]">{{ t('nearby.sourceOsm') }}</p>
        </template>
      </section>
    </template>

    <PlaceSheet :place="openPlace" @close="openPlace = null" @voted="onVoted" />

    <CityPickerSheet
      v-model:open="citySheetOpen"
      :selected-label="cityName || undefined"
      :locating="locating"
      @select="pickCity"
      @use-location="useMyLocation"
    />
  </div>
</template>
