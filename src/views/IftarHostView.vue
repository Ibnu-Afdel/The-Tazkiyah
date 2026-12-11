<script setup lang="ts">
import { computed, defineAsyncComponent, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'
import { toast } from 'vue-sonner'
import IconCrosshair from '~icons/ph/crosshair'
import IconMinus from '~icons/ph/minus'
import IconPlus from '~icons/ph/plus'
import IconShieldCheck from '~icons/ph/shield-check'
import { addDaysToGregorian, formatLocalDate, parseLocalDate } from '@shared/calendar'
import { CITIES } from '@shared/cities'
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
const locating = ref(false)
const locationError = ref('')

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
      locating.value = false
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
}

function pickCity(cLat: number, cLon: number, name: string): void {
  lat.value = cLat
  lon.value = cLon
  if (!areaName.value.trim()) {
    areaName.value = name
  }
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

      <!-- Date -->
      <Card class="space-y-2.5">
        <p class="text-sm font-semibold">{{ t('iftar.form.dateLabel') }}</p>
        <div class="-mx-4 flex snap-x snap-proximity gap-2 overflow-x-auto px-4 pb-1">
          <button
            v-for="opt in dayOptions.slice(0, 10)"
            :key="opt.hijriDay"
            type="button"
            class="min-h-[44px] shrink-0 snap-start rounded-[12px] border px-3 text-xs font-semibold tabular-nums transition-colors"
            :class="
              selectedDay === opt.hijriDay
                ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
                : 'border-[var(--hairline)] bg-[var(--bg)] text-[var(--text)]'
            "
            @click="selectedDay = opt.hijriDay"
          >
            {{ t('ramadan.dayLabel', { day: opt.hijriDay }) }}
          </button>
        </div>
      </Card>

      <!-- Place + Map -->
      <Card class="space-y-3">
        <div class="flex items-center justify-between gap-2">
          <p class="text-sm font-semibold">{{ t('iftar.form.placeLabel') }}</p>
          <Button size="sm" variant="secondary" :disabled="locating" @click="useMyLocation">
            <IconCrosshair class="h-4 w-4" />
            <span>{{ locating ? t('prayer.locating') : t('prayer.useMyLocation') }}</span>
          </Button>
        </div>

        <p v-if="locationError" class="text-xs text-[var(--danger)]">{{ locationError }}</p>

        <div class="-mx-4 flex snap-x snap-proximity gap-1.5 overflow-x-auto px-4 pb-1">
          <button
            v-for="city in CITIES.slice(0, 6)"
            :key="city.id"
            type="button"
            class="min-h-[44px] shrink-0 snap-start rounded-full border px-3.5 text-xs font-medium transition-colors"
            :class="
              Math.abs(lat - city.lat) < 0.0005 && Math.abs(lon - city.lon) < 0.0005
                ? 'border-[var(--accent)] bg-[var(--accent-soft)] font-semibold text-[var(--accent)]'
                : 'border-[var(--hairline)] bg-[var(--surface-2)] text-[var(--text)]'
            "
            @click="pickCity(city.lat, city.lon, city.name)"
          >
            {{ city.name }}
          </button>
        </div>

        <div class="h-56 w-full overflow-hidden rounded-[14px]">
          <MapPicker :lat="lat" :lon="lon" @update:coords="onMapCoords" />
        </div>
        <div
          class="flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--muted)] tabular-nums"
        >
          <span>{{ t('iftar.iftarAt', { time: computedPlaceTimes.iftarTime }) }}</span>
          <span dir="ltr"
            >{{ roundAreaCoord(lat).toFixed(2) }}, {{ roundAreaCoord(lon).toFixed(2) }}</span
          >
        </div>
      </Card>

      <!-- Details -->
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

        <div class="space-y-1.5">
          <label for="iftar-meet-time" class="block text-sm font-semibold">
            {{ t('iftar.form.meetTimeLabel') }}
          </label>
          <input
            id="iftar-meet-time"
            v-model="meetTime"
            type="time"
            class="min-h-[44px] rounded-[12px] border border-[var(--hairline)] bg-[var(--bg)] px-3 text-base tabular-nums text-[var(--text)]"
            @input="customMeetTime = true"
          />
          <p class="min-h-[16px] text-xs text-[var(--muted)]">
            {{ t('iftar.form.meetTimeHint', { iftar: computedPlaceTimes.iftarTime }) }}
          </p>
        </div>

        <div class="space-y-2">
          <p class="text-sm font-semibold">{{ t('iftar.form.placeKindLabel') }}</p>
          <div class="grid grid-cols-2 gap-2">
            <button
              v-for="pk in IFTAR_PLACE_KINDS"
              :key="pk"
              type="button"
              class="min-h-[44px] rounded-[12px] border px-3 text-sm font-semibold transition-colors"
              :class="
                placeKind === pk
                  ? 'border-[var(--accent)] bg-[var(--accent)]/12 text-[var(--accent)]'
                  : 'border-[var(--hairline)] bg-[var(--bg)] text-[var(--text)]'
              "
              @click="placeKind = pk"
            >
              {{ t(`iftar.placeKinds.${pk}`) }}
            </button>
          </div>
        </div>

        <div class="space-y-2">
          <p class="text-sm font-semibold">{{ t('iftar.form.audienceLabel') }}</p>
          <div class="grid grid-cols-2 gap-2">
            <button
              v-for="aud in IFTAR_AUDIENCES"
              :key="aud"
              type="button"
              class="min-h-[44px] rounded-[12px] border px-3 text-sm font-semibold transition-colors"
              :class="
                audience === aud
                  ? 'border-[var(--accent)] bg-[var(--accent)]/12 text-[var(--accent)]'
                  : 'border-[var(--hairline)] bg-[var(--bg)] text-[var(--text)]'
              "
              @click="audience = aud"
            >
              {{ t(`iftar.audiences.${aud}`) }}
            </button>
          </div>
        </div>

        <div class="flex items-center justify-between gap-3">
          <p class="text-sm font-semibold">{{ t('iftar.form.seatsLabel') }}</p>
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

        <div class="space-y-2">
          <div class="flex items-center justify-between gap-2">
            <p class="text-sm font-semibold">{{ t('iftar.form.notesLabel') }}</p>
            <span dir="ltr" class="text-xs font-semibold tabular-nums text-[var(--muted)]">
              {{ `${notes.length}/3` }}
            </span>
          </div>
          <div class="flex flex-wrap gap-2">
            <button
              v-for="nid in IFTAR_HOST_NOTES"
              :key="nid"
              type="button"
              class="min-h-[44px] rounded-full border px-3.5 py-1.5 text-xs font-medium transition-colors"
              :class="
                notes.includes(nid)
                  ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
                  : 'border-[var(--hairline)] bg-[var(--bg)] text-[var(--text)]'
              "
              @click="toggleNote(nid)"
            >
              {{ t(`iftar.hostNotes.${nid}`) }}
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
        {{ t('iftar.form.submitCreate') }}
      </Button>
    </template>

    <SafetyTipsModal v-model:open="safetyOpen" @acknowledged="onSafetyDone" />
    <SeekerKindModal v-model:open="seekerOpen" @selected="onSeekerDone" />
  </div>
</template>
