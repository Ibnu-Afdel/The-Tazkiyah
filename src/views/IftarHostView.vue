<script setup lang="ts">
import { computed, defineAsyncComponent, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'
import { toast } from 'vue-sonner'
import IconCaretRight from '~icons/ph/caret-right'
import IconCheck from '~icons/ph/check'
import IconCrosshair from '~icons/ph/crosshair'
import IconMapPin from '~icons/ph/map-pin'
import IconMinus from '~icons/ph/minus'
import IconPlus from '~icons/ph/plus'
import IconShieldCheck from '~icons/ph/shield-check'
import IconX from '~icons/ph/x'
import { addDaysToGregorian, formatLocalDate, parseLocalDate } from '@shared/calendar'
import { CITIES, type CityPreset } from '@shared/cities'
import {
  IFTAR_AUDIENCES,
  IFTAR_HOST_NOTES,
  IFTAR_PLACE_KINDS,
  MAX_IFTAR_SEATS,
  computePlaceIftarTimes,
  isValidAreaName,
  normalizeAreaName,
  roundAreaCoord,
} from '@shared/iftar'
import type {
  IftarAudience,
  IftarDetailResponse,
  IftarPlaceKind,
  IftarPublicSummary,
} from '@shared/types'
import IftarCard from '@/components/iftar/IftarCard.vue'
import SafetyTipsModal from '@/components/iftar/SafetyTipsModal.vue'
import SeekerKindModal from '@/components/iftar/SeekerKindModal.vue'
import Button from '@/components/ui/Button.vue'
import Card from '@/components/ui/Card.vue'
import Dialog from '@/components/ui/Dialog.vue'
import Skeleton from '@/components/ui/Skeleton.vue'
import { ApiClientError, apiRequest } from '@/lib/api'
import { useSessionStore } from '@/stores/session'

const MapPicker = defineAsyncComponent({
  loader: () => import('@/components/MapPicker.vue'),
  loadingComponent: Skeleton,
})

const { t } = useI18n()
const router = useRouter()
const session = useSessionStore()

const isRamadan = computed(() => session.dates?.hijri.month === 9)
const minDay = computed(() => (isRamadan.value ? (session.dates?.hijri.day ?? 1) : 1))
const dayOptions = computed(() => {
  const days: Array<{ hijriDay: number; date: string }> = []
  if (!session.dates || !isRamadan.value) return days
  const baseDate = parseLocalDate(session.dates.localDate)
  for (let d = minDay.value; d <= 30; d++) {
    const offset = d - minDay.value
    days.push({
      hijriDay: d,
      date: formatLocalDate(addDaysToGregorian(baseDate, offset)),
    })
  }
  return days
})

const selectedDay = ref<number>(minDay.value)
watch(
  minDay,
  (val) => {
    if (selectedDay.value < val) selectedDay.value = val
  },
  { immediate: true },
)

const selectedDateString = computed(() => {
  const found = dayOptions.value.find((d) => d.hijriDay === selectedDay.value)
  return found?.date ?? session.dates?.localDate ?? ''
})

const lat = ref<number>(session.settings?.prayerLat ?? CITIES[0]!.lat)
const lon = ref<number>(session.settings?.prayerLon ?? CITIES[0]!.lon)
const selectedCityName = ref<string>(session.settings?.prayerCity ?? CITIES[0]!.name)
const locating = ref(false)
const locationError = ref('')

const daySheetOpen = ref(false)
const spotSheetOpen = ref(false)
const showMapInSheet = ref(false)
const citySearch = ref('')
const placeKindSheetOpen = ref(false)
const audienceSheetOpen = ref(false)
const notesSheetOpen = ref(false)

const filteredCities = computed(() => {
  const q = citySearch.value.trim().toLowerCase()
  if (!q) return CITIES
  return CITIES.filter(
    (c) => c.name.toLowerCase().includes(q) || c.country.toLowerCase().includes(q),
  )
})

const computedPlaceTimes = computed(() =>
  computePlaceIftarTimes({
    lat: lat.value,
    lon: lon.value,
    localDate: selectedDateString.value || '2026-03-01',
    tz: session.user?.tz ?? 'UTC',
    method: session.settings?.prayerMethod ?? 'MWL',
    asrMethod: session.settings?.asrMethod ?? 'standard',
  }),
)

const meetTime = ref(computedPlaceTimes.value.meetTime)
const customMeetTime = ref(false)
watch(
  () => computedPlaceTimes.value.meetTime,
  (val) => {
    if (!customMeetTime.value) {
      meetTime.value = val
    }
  },
)

const areaName = ref('')
const addressDetails = ref('')
const placeKind = ref<IftarPlaceKind>('home')
const audience = ref<IftarAudience>('anyone')
const seats = ref(2)
const notes = ref<string[]>([])

const areaValid = computed(
  () => areaName.value.trim().length === 0 || isValidAreaName(areaName.value),
)

const safetyOpen = ref(false)
const seekerOpen = ref(false)
const submitting = ref(false)
const pendingAfterPrechecks = ref(false)

const spotSummaryLabel = computed(() => {
  if (selectedCityName.value) return selectedCityName.value
  return `${roundAreaCoord(lat.value).toFixed(2)}, ${roundAreaCoord(lon.value).toFixed(2)}`
})

const previewSummary = computed<IftarPublicSummary>(() => ({
  id: 'preview',
  demo: false,
  hostId: session.user?.id ?? 0,
  hostName: session.user?.displayName ?? '',
  date: selectedDateString.value,
  hijriDay: selectedDay.value,
  meetTime: meetTime.value,
  iftarTime: computedPlaceTimes.value.iftarTime,
  tz: session.user?.tz ?? 'UTC',
  areaLat: roundAreaCoord(lat.value),
  areaLon: roundAreaCoord(lon.value),
  areaName: normalizeAreaName(areaName.value) || t('iftar.form.areaNamePlaceholder'),
  placeKind: placeKind.value,
  audience: audience.value,
  seats: seats.value,
  seatsTaken: 0,
  seatsLeft: seats.value,
  notes: notes.value,
  status: 'open',
}))

function toggleNote(noteId: string): void {
  if (notes.value.includes(noteId)) {
    notes.value = notes.value.filter((n) => n !== noteId)
  } else if (notes.value.length < 3) {
    notes.value = [...notes.value, noteId]
  }
}

function useMyLocation(): void {
  if (typeof navigator === 'undefined' || !navigator.geolocation) {
    locationError.value = t('prayer.locationUnsupported')
    return
  }
  locating.value = true
  locationError.value = ''
  navigator.geolocation.getCurrentPosition(
    (pos) => {
      lat.value = Math.round(pos.coords.latitude * 10000) / 10000
      lon.value = Math.round(pos.coords.longitude * 10000) / 10000
      selectedCityName.value = ''
      locating.value = false
      spotSheetOpen.value = false
    },
    () => {
      locating.value = false
      locationError.value = t('prayer.locationDenied')
    },
    { enableHighAccuracy: true, timeout: 10_000 },
  )
}

function onMapCoords(coords: { lat: number; lon: number }): void {
  lat.value = Math.round(coords.lat * 10000) / 10000
  lon.value = Math.round(coords.lon * 10000) / 10000
  selectedCityName.value = ''
}

function pickCity(city: CityPreset): void {
  lat.value = city.lat
  lon.value = city.lon
  selectedCityName.value = city.name
  if (!areaName.value.trim()) {
    areaName.value = city.name
  }
  citySearch.value = ''
  spotSheetOpen.value = false
}

function stepPrechecksOrSubmit(): void {
  const seenSafety =
    typeof localStorage !== 'undefined' &&
    localStorage.getItem('tazkiyah_safety_tips_seen_v1') === '1'
  if (!seenSafety) {
    pendingAfterPrechecks.value = true
    safetyOpen.value = true
    return
  }
  if (!session.user?.seekerKind) {
    pendingAfterPrechecks.value = true
    seekerOpen.value = true
    return
  }
  void doPublish()
}

function onSafetyDone(): void {
  if (!pendingAfterPrechecks.value) return
  if (!session.user?.seekerKind) {
    seekerOpen.value = true
    return
  }
  pendingAfterPrechecks.value = false
  void doPublish()
}

function onSeekerDone(): void {
  if (!pendingAfterPrechecks.value) return
  pendingAfterPrechecks.value = false
  void doPublish()
}

async function doPublish(): Promise<void> {
  if (submitting.value || !session.online) return
  if (!isValidAreaName(areaName.value)) {
    toast.error(t('errors.area_name_invalid'))
    return
  }

  submitting.value = true
  try {
    const res = await apiRequest<{ iftar: IftarDetailResponse }>('/iftars', {
      method: 'POST',
      body: {
        hijriDay: selectedDay.value,
        lat: lat.value,
        lon: lon.value,
        areaName: normalizeAreaName(areaName.value),
        addressDetails: addressDetails.value.trim() || null,
        placeKind: placeKind.value,
        audience: audience.value,
        seats: seats.value,
        meetTime: meetTime.value,
        notes: notes.value,
      },
    })
    toast.success(t('iftar.form.createdToast'))
    await router.replace(`/iftar/${res.iftar.id}`)
  } catch (err) {
    if (err instanceof ApiClientError) {
      toast.error(t(`errors.${err.code}`, err.message))
    } else {
      toast.error(t('errors.generic'))
    }
  } finally {
    submitting.value = false
  }
}

async function enableDemoRamadan(): Promise<void> {
  await session.updateSettings({ ramadan_preview_day: 5 })
}
</script>

<template>
  <div class="space-y-4">
    <Card v-if="!isRamadan" class="space-y-3">
      <h2 class="text-base font-bold">{{ t('iftar.ramadanOnlyTitle') }}</h2>
      <p class="text-sm text-[var(--muted)]">{{ t('iftar.ramadanOnlyBody') }}</p>
      <Button v-if="session.flags.demo" size="sm" @click="enableDemoRamadan">
        {{ t('today.demoPreviewButton') }}
      </Button>
    </Card>

    <template v-else>
      <div
        class="flex items-start gap-2.5 rounded-[16px] border border-[var(--accent)]/25 bg-[var(--accent-soft)] px-3.5 py-2.5 text-xs leading-relaxed text-[var(--text)]"
      >
        <IconShieldCheck class="mt-0.5 h-4 w-4 shrink-0 text-[var(--accent)]" />
        <p>{{ t('iftar.form.privacyNote') }}</p>
      </div>

      <!-- When & Where (grouped picker rows) -->
      <Card padding="none" class="divide-y divide-[var(--hairline)] overflow-hidden">
        <!-- Ramadan day -->
        <button
          type="button"
          class="press-row flex min-h-[54px] w-full items-center justify-between gap-3 px-4 py-3 text-start"
          @click="daySheetOpen = true"
        >
          <span class="text-sm font-semibold text-[var(--text)]">{{
            t('iftar.form.dateLabel')
          }}</span>
          <span class="flex shrink-0 items-center gap-1.5 text-sm font-medium text-[var(--accent)]">
            <span class="tabular-nums">{{ t('ramadan.dayLabel', { day: selectedDay }) }}</span>
            <IconCaretRight class="h-4 w-4 text-[var(--muted)] rtl:rotate-180" />
          </span>
        </button>

        <!-- Meeting spot (city / GPS / map pin in sheet) -->
        <button
          type="button"
          class="press-row flex min-h-[54px] w-full items-center justify-between gap-3 px-4 py-3 text-start"
          @click="spotSheetOpen = true"
        >
          <div class="min-w-0">
            <p class="text-sm font-semibold text-[var(--text)]">{{ t('iftar.form.placeLabel') }}</p>
            <p class="text-xs text-[var(--muted)] tabular-nums">
              {{ t('iftar.iftarAt', { time: computedPlaceTimes.iftarTime }) }}
            </p>
          </div>
          <span
            class="flex min-w-0 max-w-[55%] items-center gap-1.5 text-sm font-medium text-[var(--accent)]"
          >
            <IconMapPin class="h-4 w-4 shrink-0" />
            <span class="truncate">{{ spotSummaryLabel }}</span>
            <IconCaretRight class="h-4 w-4 shrink-0 text-[var(--muted)] rtl:rotate-180" />
          </span>
        </button>

        <!-- Meeting time -->
        <div class="space-y-1.5 px-4 py-3">
          <div class="flex items-center justify-between gap-3">
            <label for="iftar-meet-time" class="text-sm font-semibold text-[var(--text)]">
              {{ t('iftar.form.meetTimeLabel') }}
            </label>
            <input
              id="iftar-meet-time"
              v-model="meetTime"
              type="time"
              class="min-h-[44px] rounded-[12px] border border-[var(--hairline)] bg-[var(--bg)] px-3 text-base tabular-nums text-[var(--text)]"
              @input="customMeetTime = true"
            />
          </div>
          <p class="text-xs text-[var(--muted)]">
            {{ t('iftar.form.meetTimeHint', { iftar: computedPlaceTimes.iftarTime }) }}
          </p>
        </div>
      </Card>

      <!-- Area & Private Address -->
      <Card class="space-y-4">
        <div class="space-y-1.5">
          <label for="iftar-area" class="block text-sm font-semibold">
            {{ t('iftar.form.areaNameLabel') }}
          </label>
          <input
            id="iftar-area"
            v-model="areaName"
            type="text"
            enterkeyhint="next"
            maxlength="40"
            :placeholder="t('iftar.form.areaNamePlaceholder')"
            class="min-h-[44px] w-full rounded-[12px] border border-[var(--hairline)] bg-[var(--bg)] px-3 text-base text-[var(--text)] focus-visible:border-[var(--accent)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]/25"
          />
          <p v-if="!areaValid" class="text-xs text-[var(--danger)]">
            {{ t('iftar.form.areaNameInvalid') }}
          </p>
          <p v-else class="text-xs text-[var(--muted)]">{{ t('iftar.form.areaNameHint') }}</p>
        </div>

        <div class="space-y-1.5">
          <label for="iftar-address" class="block text-sm font-semibold">
            {{ t('iftar.form.addressDetailsLabel') }}
          </label>
          <textarea
            id="iftar-address"
            v-model="addressDetails"
            rows="2"
            enterkeyhint="done"
            maxlength="140"
            :placeholder="t('iftar.form.addressDetailsPlaceholder')"
            class="w-full rounded-[12px] border border-[var(--hairline)] bg-[var(--bg)] p-3 text-base text-[var(--text)] focus-visible:border-[var(--accent)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]/25"
          />
        </div>
      </Card>

      <!-- Details & Preferences (grouped picker rows) -->
      <Card padding="none" class="divide-y divide-[var(--hairline)] overflow-hidden">
        <!-- Kind of place -->
        <button
          type="button"
          class="press-row flex min-h-[54px] w-full items-center justify-between gap-3 px-4 py-3 text-start"
          @click="placeKindSheetOpen = true"
        >
          <span class="text-sm font-semibold text-[var(--text)]">
            {{ t('iftar.form.placeKindLabel') }}
          </span>
          <span class="flex shrink-0 items-center gap-1.5 text-sm font-medium text-[var(--accent)]">
            <span>{{ t(`iftar.placeKinds.${placeKind}`) }}</span>
            <IconCaretRight class="h-4 w-4 text-[var(--muted)] rtl:rotate-180" />
          </span>
        </button>

        <!-- Who can join -->
        <button
          type="button"
          class="press-row flex min-h-[54px] w-full items-center justify-between gap-3 px-4 py-3 text-start"
          @click="audienceSheetOpen = true"
        >
          <span class="text-sm font-semibold text-[var(--text)]">
            {{ t('iftar.form.audienceLabel') }}
          </span>
          <span class="flex shrink-0 items-center gap-1.5 text-sm font-medium text-[var(--accent)]">
            <span>{{ t(`iftar.audiences.${audience}`) }}</span>
            <IconCaretRight class="h-4 w-4 text-[var(--muted)] rtl:rotate-180" />
          </span>
        </button>

        <!-- Seats -->
        <div class="flex min-h-[54px] items-center justify-between gap-3 px-4 py-2.5">
          <p class="text-sm font-semibold text-[var(--text)]">{{ t('iftar.form.seatsLabel') }}</p>
          <div class="flex items-center gap-2">
            <Button
              size="sm"
              variant="secondary"
              :aria-label="t('iftar.form.seatsLabel')"
              :disabled="seats <= 1"
              @click="seats = Math.max(1, seats - 1)"
            >
              <IconMinus class="h-4 w-4" />
            </Button>
            <span class="w-8 text-center text-base font-bold tabular-nums">{{ seats }}</span>
            <Button
              size="sm"
              variant="secondary"
              :aria-label="t('iftar.form.seatsLabel')"
              :disabled="seats >= MAX_IFTAR_SEATS"
              @click="seats = Math.min(MAX_IFTAR_SEATS, seats + 1)"
            >
              <IconPlus class="h-4 w-4" />
            </Button>
          </div>
        </div>

        <!-- Helpful notes -->
        <div>
          <button
            type="button"
            class="press-row flex min-h-[54px] w-full items-center justify-between gap-3 px-4 py-3 text-start"
            @click="notesSheetOpen = true"
          >
            <span class="text-sm font-semibold text-[var(--text)]">
              {{ t('iftar.form.notesLabel') }}
            </span>
            <span
              class="flex shrink-0 items-center gap-1.5 text-sm font-medium tabular-nums"
              :class="notes.length > 0 ? 'text-[var(--accent)]' : 'text-[var(--muted)]'"
            >
              <span dir="ltr">{{ `${notes.length}/3` }}</span>
              <IconCaretRight class="h-4 w-4 text-[var(--muted)] rtl:rotate-180" />
            </span>
          </button>

          <div v-if="notes.length > 0" class="flex flex-wrap gap-1.5 px-4 pb-3">
            <button
              v-for="nid in notes"
              :key="nid"
              type="button"
              class="inline-flex min-h-[36px] items-center gap-1 rounded-full border border-[var(--accent)]/35 bg-[var(--accent-soft)] px-3 py-1 text-xs font-medium text-[var(--accent)]"
              @click="toggleNote(nid)"
            >
              <span>{{ t(`iftar.hostNotes.${nid}`) }}</span>
              <IconX class="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </Card>

      <!-- Preview -->
      <div class="space-y-2">
        <p class="text-xs font-semibold uppercase tracking-wide text-[var(--muted)]">
          {{ t('iftar.form.previewLabel') }}
        </p>
        <IftarCard :iftar="previewSummary" :clickable="false" />
      </div>

      <Button
        block
        size="lg"
        :disabled="submitting || !session.online || !isValidAreaName(areaName)"
        @click="stepPrechecksOrSubmit"
      >
        <span
          v-if="submitting"
          aria-hidden="true"
          class="h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent"
        />
        <span>{{ t('iftar.form.submitCreate') }}</span>
      </Button>
    </template>

    <!-- Sheet: Ramadan day picker -->
    <Dialog v-model:open="daySheetOpen" :sheet="true" :title="t('iftar.form.dateLabel')">
      <div class="max-h-72 divide-y divide-[var(--hairline)] overflow-y-auto overscroll-contain">
        <button
          v-for="opt in dayOptions"
          :key="opt.hijriDay"
          type="button"
          class="press-row flex min-h-[48px] w-full items-center justify-between gap-2 px-2 py-2.5 text-start text-sm"
          :class="
            selectedDay === opt.hijriDay
              ? 'font-semibold text-[var(--accent)]'
              : 'font-medium text-[var(--text)]'
          "
          @click="
            () => {
              selectedDay = opt.hijriDay
              daySheetOpen = false
            }
          "
        >
          <span class="tabular-nums">{{ t('ramadan.dayLabel', { day: opt.hijriDay }) }}</span>
          <span class="flex items-center gap-2 text-xs text-[var(--muted)] tabular-nums">
            <span dir="ltr">{{ opt.date }}</span>
            <IconCheck v-if="selectedDay === opt.hijriDay" class="h-4 w-4 text-[var(--accent)]" />
          </span>
        </button>
      </div>
    </Dialog>

    <!-- Sheet: Meeting spot (GPS / city search / optional map pin) -->
    <Dialog v-model:open="spotSheetOpen" :sheet="true" :title="t('iftar.form.placeLabel')">
      <div class="space-y-3">
        <div class="flex flex-wrap gap-2">
          <Button size="sm" :disabled="locating" @click="useMyLocation">
            <IconCrosshair class="h-4 w-4" />
            <span>{{ locating ? t('prayer.locating') : t('prayer.useMyLocation') }}</span>
          </Button>
          <Button variant="secondary" size="sm" @click="showMapInSheet = !showMapInSheet">
            <IconMapPin class="h-4 w-4" />
            <span>{{ t('prayer.mapPin') }}</span>
          </Button>
        </div>

        <p
          v-if="locationError"
          class="rounded-[12px] bg-[var(--sand)] px-3 py-2 text-xs text-[var(--danger)]"
        >
          {{ locationError }}
        </p>

        <div v-if="showMapInSheet" class="space-y-2">
          <div class="h-52 w-full overflow-hidden rounded-[14px]">
            <MapPicker :lat="lat" :lon="lon" @update:coords="onMapCoords" />
          </div>
          <div class="flex items-center justify-between text-xs text-[var(--muted)] tabular-nums">
            <span>{{ t('iftar.iftarAt', { time: computedPlaceTimes.iftarTime }) }}</span>
            <span dir="ltr"
              >{{ roundAreaCoord(lat).toFixed(2) }}, {{ roundAreaCoord(lon).toFixed(2) }}</span
            >
          </div>
          <Button block size="sm" @click="spotSheetOpen = false">
            {{ t('app.save') }}
          </Button>
        </div>

        <div class="space-y-2">
          <input
            v-model="citySearch"
            type="search"
            enterkeyhint="search"
            autocorrect="off"
            :placeholder="t('prayer.searchCity')"
            :aria-label="t('prayer.searchCity')"
            class="min-h-[44px] w-full rounded-[12px] border border-[var(--hairline)] bg-[var(--bg)] px-3 text-base text-[var(--text)] focus-visible:border-[var(--accent)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]/25"
          />
          <div
            class="max-h-56 divide-y divide-[var(--hairline)] overflow-y-auto overscroll-contain"
          >
            <button
              v-for="city in filteredCities"
              :key="city.id"
              type="button"
              class="press-row flex min-h-[46px] w-full items-center justify-between gap-2 px-2 py-2 text-start text-sm font-medium"
              :class="
                selectedCityName === city.name
                  ? 'font-semibold text-[var(--accent)]'
                  : 'text-[var(--text)]'
              "
              @click="pickCity(city)"
            >
              <span class="min-w-0 truncate">{{ city.name }}</span>
              <span class="flex shrink-0 items-center gap-2 text-xs text-[var(--muted)]">
                <span>{{ city.country }}</span>
                <IconCheck
                  v-if="selectedCityName === city.name"
                  class="h-4 w-4 text-[var(--accent)]"
                />
              </span>
            </button>
          </div>
        </div>
      </div>
    </Dialog>

    <!-- Sheet: Kind of place -->
    <Dialog v-model:open="placeKindSheetOpen" :sheet="true" :title="t('iftar.form.placeKindLabel')">
      <div class="divide-y divide-[var(--hairline)]">
        <button
          v-for="pk in IFTAR_PLACE_KINDS"
          :key="pk"
          type="button"
          class="press-row flex min-h-[50px] w-full items-center justify-between gap-3 px-2 py-2.5 text-start text-sm"
          :class="
            placeKind === pk
              ? 'font-semibold text-[var(--accent)]'
              : 'font-medium text-[var(--text)]'
          "
          @click="
            () => {
              placeKind = pk
              placeKindSheetOpen = false
            }
          "
        >
          <span>{{ t(`iftar.placeKinds.${pk}`) }}</span>
          <IconCheck v-if="placeKind === pk" class="h-4 w-4 text-[var(--accent)]" />
        </button>
      </div>
    </Dialog>

    <!-- Sheet: Who can join -->
    <Dialog v-model:open="audienceSheetOpen" :sheet="true" :title="t('iftar.form.audienceLabel')">
      <div class="divide-y divide-[var(--hairline)]">
        <button
          v-for="aud in IFTAR_AUDIENCES"
          :key="aud"
          type="button"
          class="press-row flex min-h-[50px] w-full items-center justify-between gap-3 px-2 py-2.5 text-start text-sm"
          :class="
            audience === aud
              ? 'font-semibold text-[var(--accent)]'
              : 'font-medium text-[var(--text)]'
          "
          @click="
            () => {
              audience = aud
              audienceSheetOpen = false
            }
          "
        >
          <span>{{ t(`iftar.audiences.${aud}`) }}</span>
          <IconCheck v-if="audience === aud" class="h-4 w-4 text-[var(--accent)]" />
        </button>
      </div>
    </Dialog>

    <!-- Sheet: Helpful notes (multi-select up to 3) -->
    <Dialog v-model:open="notesSheetOpen" :sheet="true" :title="t('iftar.form.notesLabel')">
      <div class="space-y-4">
        <div class="max-h-72 divide-y divide-[var(--hairline)] overflow-y-auto overscroll-contain">
          <button
            v-for="nid in IFTAR_HOST_NOTES"
            :key="nid"
            type="button"
            :disabled="!notes.includes(nid) && notes.length >= 3"
            class="press-row flex min-h-[50px] w-full items-center justify-between gap-3 px-2 py-2.5 text-start text-sm disabled:opacity-45"
            :class="
              notes.includes(nid)
                ? 'font-semibold text-[var(--accent)]'
                : 'font-medium text-[var(--text)]'
            "
            @click="toggleNote(nid)"
          >
            <span>{{ t(`iftar.hostNotes.${nid}`) }}</span>
            <span
              class="flex h-6 w-6 shrink-0 items-center justify-center rounded-full border transition-colors"
              :class="
                notes.includes(nid)
                  ? 'border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-fg)]'
                  : 'border-[var(--hairline)] bg-[var(--surface)]'
              "
            >
              <IconCheck v-if="notes.includes(nid)" class="h-3.5 w-3.5" />
            </span>
          </button>
        </div>

        <Button block size="lg" @click="notesSheetOpen = false">
          {{ t('app.save') }}
        </Button>
      </div>
    </Dialog>

    <SafetyTipsModal v-model:open="safetyOpen" @acknowledged="onSafetyDone" />
    <SeekerKindModal v-model:open="seekerOpen" @selected="onSeekerDone" />
  </div>
</template>
