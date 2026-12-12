<script setup lang="ts">
// Nearby mosques and halal food, as in the Telegram app, with the qibla one tap away.
import { computed, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'
import { toast } from 'vue-sonner'
import IconArrowUpRight from '~icons/ph/arrow-up-right'
import IconCaretDown from '~icons/ph/caret-down'
import IconCaretRight from '~icons/ph/caret-right'
import IconCompass from '~icons/ph/compass'
import IconCrosshair from '~icons/ph/crosshair-simple'
import IconFlag from '~icons/ph/flag'
import IconForkKnife from '~icons/ph/fork-knife-fill'
import IconMapPin from '~icons/ph/map-pin'
import IconMosque from '~icons/ph/mosque-fill'
import type { CityPreset } from '@shared/cities'
import { computeQiblaBearing } from '@shared/prayer'
import { compassPoint, formatDistance } from '@shared/qibla'
import type {
  HalalLevel,
  NearbyPlace,
  NearbyPlaceKind,
  NearbyPlacesResponse,
  PlaceReportIssue,
  PlaceReportRequest,
} from '@shared/types'
import CityPickerSheet from '@/components/iftar/CityPickerSheet.vue'
import Badge from '@/components/ui/Badge.vue'
import Button from '@/components/ui/Button.vue'
import Card from '@/components/ui/Card.vue'
import Dialog from '@/components/ui/Dialog.vue'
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
const REPORT_ISSUES: PlaceReportIssue[] = ['halal', 'closed', 'location', 'other']
const reportTarget = ref<NearbyPlace | null>(null)
const reportIssue = ref<PlaceReportIssue>('halal')
const reportDetails = ref('')
const reporting = ref(false)

function openReport(p: NearbyPlace): void {
  reportTarget.value = p
  reportIssue.value = kind.value === 'halal' ? 'halal' : 'closed'
  reportDetails.value = ''
}

async function sendReport(): Promise<void> {
  const placeId = reportTarget.value?.makanId
  if (!placeId || reporting.value) return
  reporting.value = true
  try {
    const body: PlaceReportRequest = {
      placeId,
      issue: reportIssue.value,
      details: reportDetails.value.trim() || undefined,
    }
    await apiRequest('/places/report', { method: 'POST', body })
    toast.success(t('nearby.reportSent'))
    reportTarget.value = null
  } catch {
    toast.error(t('nearby.reportFailed'))
  } finally {
    reporting.value = false
  }
}

function mapsHref(p: NearbyPlace): string {
  return `https://www.google.com/maps/search/?api=1&query=${p.lat},${p.lon}`
}

watch([kind, origin], search)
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
          <div class="flex flex-wrap justify-center gap-2">
            <Button size="sm" variant="secondary" @click="kind = 'mosque'">
              {{ t('nearby.showMosques') }}
            </Button>
            <a
              v-if="result.suggestUrl"
              :href="result.suggestUrl"
              target="_blank"
              rel="noopener noreferrer"
              class="press-row inline-flex min-h-[44px] items-center rounded-[var(--radius-button)] border border-[var(--hairline)] px-3.5 text-sm font-semibold text-[var(--text)]"
            >
              {{ t('nearby.suggestPlace') }}
            </a>
          </div>
        </template>
      </Card>

      <ul v-else class="space-y-2">
        <li
          v-for="p in result.places"
          :key="`${p.lat},${p.lon}`"
          class="flex items-stretch rounded-[var(--radius-card)] border border-[var(--hairline)] bg-[var(--surface)]"
        >
          <a
            :href="mapsHref(p)"
            target="_blank"
            rel="noopener noreferrer"
            class="press-row flex min-w-0 flex-1 items-center gap-3 rounded-[var(--radius-card)] p-3"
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
          <button
            v-if="p.makanId"
            type="button"
            :aria-label="t('nearby.report')"
            :title="t('nearby.report')"
            class="press-row inline-flex w-11 shrink-0 items-center justify-center border-s border-[var(--hairline)] text-[var(--muted)] hover:text-[var(--danger)]"
            @click="openReport(p)"
          >
            <IconFlag class="h-4 w-4" />
          </button>
        </li>
      </ul>

      <div v-if="result.places.length > 0" class="space-y-0.5 text-[11px] text-[var(--muted)]">
        <p v-if="result.places.some((p) => p.source === 'makan')">{{ t('nearby.sourceMakan') }}</p>
        <p v-if="result.places.some((p) => p.source === 'osm')">{{ t('nearby.sourceOsm') }}</p>
      </div>
    </template>

    <Dialog
      sheet
      :open="reportTarget !== null"
      :title="t('nearby.reportTitle')"
      :description="t('nearby.reportBody')"
      @update:open="(v) => !v && (reportTarget = null)"
    >
      <div class="space-y-4">
        <p dir="auto" class="text-sm font-semibold text-[var(--text)]">{{ reportTarget?.name }}</p>
        <fieldset class="space-y-2">
          <legend class="sr-only">{{ t('nearby.reportTitle') }}</legend>
          <label
            v-for="issue in REPORT_ISSUES"
            :key="issue"
            class="press-row flex min-h-[48px] cursor-pointer items-center gap-3 rounded-[var(--radius-button)] border px-3.5 text-sm"
            :class="
              reportIssue === issue
                ? 'border-[var(--accent)] bg-[var(--accent-soft)] font-semibold text-[var(--text)]'
                : 'border-[var(--hairline)] text-[var(--text)]'
            "
          >
            <input
              v-model="reportIssue"
              type="radio"
              :value="issue"
              class="accent-[var(--accent)]"
            />
            {{ t(`nearby.reportIssue.${issue}`) }}
          </label>
        </fieldset>
        <textarea
          v-model="reportDetails"
          dir="auto"
          rows="3"
          maxlength="500"
          :placeholder="t('nearby.reportDetails')"
          class="w-full resize-none rounded-[var(--radius-button)] border border-[var(--hairline)] bg-[var(--bg)] p-3 text-base text-[var(--text)] placeholder:text-[var(--muted)]"
        />
        <div class="flex justify-end gap-2">
          <Button variant="secondary" @click="reportTarget = null">{{ t('app.cancel') }}</Button>
          <Button :disabled="reporting" @click="sendReport">{{ t('nearby.reportSend') }}</Button>
        </div>
      </div>
    </Dialog>

    <CityPickerSheet
      v-model:open="citySheetOpen"
      :selected-label="cityName || undefined"
      :locating="locating"
      @select="pickCity"
      @use-location="useMyLocation"
    />
  </div>
</template>
