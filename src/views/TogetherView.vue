<script setup lang="ts">
import { computed, defineAsyncComponent, onMounted, onUnmounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute, useRouter } from 'vue-router'
import IconCaretDown from '~icons/ph/caret-down'
import IconCheck from '~icons/ph/check'
import IconCrosshair from '~icons/ph/crosshair'
import IconForkKnife from '~icons/ph/fork-knife'
import IconList from '~icons/ph/list'
import IconMapPin from '~icons/ph/map-pin'
import IconMapTrifold from '~icons/ph/map-trifold'
import IconPlus from '~icons/ph/plus'
import { addDaysToGregorian, formatLocalDate, parseLocalDate } from '@shared/calendar'
import type { CityPreset } from '@shared/cities'
import { IFTAR_AUDIENCES } from '@shared/iftar'
import type { IftarAudience, IftarDetailResponse, IftarPublicSummary } from '@shared/types'
import CityPickerSheet from '@/components/iftar/CityPickerSheet.vue'
import IftarCard from '@/components/iftar/IftarCard.vue'
import CirclesPanel from '@/components/together/CirclesPanel.vue'
import LeaguePanel from '@/components/together/LeaguePanel.vue'
import NearbyMosquesPanel from '@/components/together/NearbyMosquesPanel.vue'
import Button from '@/components/ui/Button.vue'
import Card from '@/components/ui/Card.vue'
import Dialog from '@/components/ui/Dialog.vue'
import SegmentedTabs from '@/components/ui/SegmentedTabs.vue'
import Skeleton from '@/components/ui/Skeleton.vue'
import Switch from '@/components/ui/Switch.vue'
import { apiRequest } from '@/lib/api'
import { useSessionStore } from '@/stores/session'

const IftarNearbyMap = defineAsyncComponent({
  loader: () => import('@/components/iftar/IftarNearbyMap.vue'),
  loadingComponent: Skeleton,
})

const { t } = useI18n()
const route = useRoute()
const router = useRouter()
const session = useSessionStore()

const isRamadan = computed(() => session.dates?.hijri.month === 9)
const section = ref<'iftar' | 'circles' | 'leagues' | 'nearby'>(
  route.query.section === 'circles'
    ? 'circles'
    : route.query.section === 'leagues'
      ? 'leagues'
      : route.query.section === 'nearby'
        ? 'nearby'
        : isRamadan.value
          ? 'iftar'
          : 'leagues',
)
const tab = ref<'nearby' | 'mine'>('nearby')
const viewMode = ref<'list' | 'map'>('list')
const hideUnavailable = ref(false)
const audienceFilter = ref<'all' | IftarAudience>('all')

const searchCoords = ref<{ lat: number; lon: number; label?: string } | null>(
  session.settings?.prayerLat != null && session.settings?.prayerLon != null
    ? {
        lat: session.settings.prayerLat,
        lon: session.settings.prayerLon,
        label: session.settings.prayerCity ?? undefined,
      }
    : null,
)
const locating = ref(false)
const locationError = ref('')
const citySheetOpen = ref(false)
const daySheetOpen = ref(false)
const audienceSheetOpen = ref(false)

const selectedDayLabel = computed(() => {
  const found = dayOptions.value.find((d) => d.date === selectedDate.value)
  const dayNum = found?.hijriDay ?? session.dates?.hijri.day ?? 1
  return t('ramadan.dayLabel', { day: dayNum })
})

const dayOptions = computed(() => {
  if (!session.dates || !isRamadan.value) return []
  const base = parseLocalDate(session.dates.localDate)
  const list: Array<{ hijriDay: number; date: string }> = []
  const maxDays = Math.min(7, 30 - session.dates.hijri.day + 1)
  for (let i = 0; i < maxDays; i++) {
    list.push({
      hijriDay: session.dates.hijri.day + i,
      date: formatLocalDate(addDaysToGregorian(base, i)),
    })
  }
  return list
})

const selectedDate = ref(session.dates?.localDate ?? '')
watch(
  () => session.dates?.localDate,
  (d) => {
    if (d && !selectedDate.value) selectedDate.value = d
  },
  { immediate: true },
)

const loadingNearby = ref(false)
const nearbyItems = ref<IftarPublicSummary[]>([])
const loadingMine = ref(false)
const mineData = ref<{
  hosting: IftarDetailResponse[]
  requested: IftarDetailResponse[]
  past: IftarDetailResponse[]
}>({ hosting: [], requested: [], past: [] })
let demoRefreshTimer: ReturnType<typeof setTimeout> | null = null

function clearDemoTimer(): void {
  if (demoRefreshTimer) {
    clearTimeout(demoRefreshTimer)
    demoRefreshTimer = null
  }
}

function scheduleDemoRefreshIfPending(
  list: Array<{ demo: boolean; myRequest?: { status: string; demoAutoAcceptMs?: number } | null }>,
): void {
  clearDemoTimer()
  const pending = list.find(
    (item) =>
      item.demo &&
      item.myRequest?.status === 'pending' &&
      item.myRequest.demoAutoAcceptMs !== undefined,
  )
  if (!pending?.myRequest?.demoAutoAcceptMs) return
  demoRefreshTimer = setTimeout(
    async () => {
      await Promise.all([
        fetchNearby(),
        fetchMine(),
        session.checkIftarUpdates({ showToast: true }),
      ])
    },
    Math.max(300, Math.min(10_000, pending.myRequest.demoAutoAcceptMs + 250)),
  )
}

const filteredNearby = computed(() => {
  let list = nearbyItems.value
  if (audienceFilter.value !== 'all') {
    list = list.filter((i) => i.audience === audienceFilter.value)
  }
  if (hideUnavailable.value) {
    list = list.filter((i) => i.joinAllowed !== false && i.seatsLeft > 0)
  }
  return list
})

async function fetchNearby(): Promise<void> {
  if (!searchCoords.value || !isRamadan.value) return
  loadingNearby.value = true
  try {
    const params = new URLSearchParams({
      lat: String(searchCoords.value.lat),
      lon: String(searchCoords.value.lon),
    })
    if (selectedDate.value) params.set('date', selectedDate.value)
    const res = await apiRequest<{ date: string; iftars: IftarPublicSummary[] }>(
      `/iftars/nearby?${params.toString()}`,
    )
    nearbyItems.value = res.iftars
    scheduleDemoRefreshIfPending(res.iftars)
  } finally {
    loadingNearby.value = false
  }
}

async function fetchMine(): Promise<void> {
  if (!isRamadan.value) return
  loadingMine.value = true
  try {
    const res = await apiRequest<{
      hosting: IftarDetailResponse[]
      requested: IftarDetailResponse[]
      past: IftarDetailResponse[]
    }>('/iftars/mine')
    mineData.value = res
    scheduleDemoRefreshIfPending(res.requested)
  } finally {
    loadingMine.value = false
  }
}

function useDeviceLocation(): void {
  if (typeof navigator === 'undefined' || !navigator.geolocation) {
    locationError.value = t('prayer.locationUnsupported')
    return
  }
  locating.value = true
  locationError.value = ''
  navigator.geolocation.getCurrentPosition(
    (pos) => {
      searchCoords.value = {
        lat: Math.round(pos.coords.latitude * 100) / 100,
        lon: Math.round(pos.coords.longitude * 100) / 100,
      }
      locating.value = false
      citySheetOpen.value = false
      void fetchNearby()
    },
    () => {
      locating.value = false
      locationError.value = t('prayer.locationDenied')
    },
    { enableHighAccuracy: false, timeout: 10_000 },
  )
}

function pickCity(city: CityPreset): void {
  locationError.value = ''
  searchCoords.value = { lat: city.lat, lon: city.lon, label: city.name }
  void fetchNearby()
}

function openDetail(iftar: IftarPublicSummary): void {
  void router.push(`/iftar/${iftar.id}`)
}

watch(isRamadan, (nowRamadan) => {
  if (nowRamadan && !route.query.section) {
    section.value = 'iftar'
  }
})

watch(
  () => route.query.section,
  (val) => {
    if (val === 'leagues' || val === 'iftar' || val === 'circles' || val === 'nearby') {
      section.value = val
    }
  },
)

function setSection(next: 'iftar' | 'circles' | 'leagues' | 'nearby'): void {
  section.value = next
  const nextQuery = { ...route.query, section: next }
  if (next !== 'circles') {
    const rest = Object.fromEntries(Object.entries(nextQuery).filter(([k]) => k !== 'circle'))
    void router.replace({ query: rest })
    return
  }
  void router.replace({ query: nextQuery })
}

async function enableDemoRamadan(): Promise<void> {
  await session.updateSettings({ ramadan_preview_day: 5 })
  section.value = 'iftar'
}

onMounted(() => {
  if (isRamadan.value) {
    if (searchCoords.value) void fetchNearby()
    void fetchMine()
    void session.checkIftarUpdates({ ack: false, showToast: true })
  }
})

onUnmounted(() => {
  clearDemoTimer()
})

watch([selectedDate, isRamadan], () => {
  if (isRamadan.value) {
    if (searchCoords.value) void fetchNearby()
  }
})

watch(tab, (next) => {
  if (next === 'mine' && isRamadan.value) {
    void fetchMine()
    void session.checkIftarUpdates({ ack: true, showToast: false })
  }
})
</script>

<template>
  <div class="space-y-4">
    <div class="flex items-center justify-between gap-3">
      <h1 class="text-[22px] font-bold">
        {{ section === 'iftar' && isRamadan ? t('iftar.title') : t('together.title') }}
      </h1>
      <Button v-if="section === 'iftar' && isRamadan" size="sm" @click="router.push('/iftar/host')">
        <IconPlus class="h-4 w-4" />
        <span>{{ t('iftar.hostAction') }}</span>
      </Button>
    </div>

    <!-- Top Together section tabs -->
    <SegmentedTabs
      :model-value="section"
      :options="[
        {
          value: 'iftar',
          label: t('together.iftarTab'),
          dot: session.unseenIftarUpdates > 0,
        },
        { value: 'circles', label: t('together.circlesTab') },
        { value: 'leagues', label: t('together.leaguesTab') },
        { value: 'nearby', label: t('together.nearbyTab') },
      ]"
      @update:model-value="(val) => setSection(val as 'iftar' | 'circles' | 'leagues' | 'nearby')"
    />

    <CirclesPanel v-if="section === 'circles'" />
    <LeaguePanel v-else-if="section === 'leagues'" />
    <NearbyMosquesPanel v-else-if="section === 'nearby'" />

    <template v-else>
      <Card v-if="!isRamadan" class="space-y-3">
        <h2 class="text-base font-bold">{{ t('iftar.ramadanOnlyTitle') }}</h2>
        <p class="text-sm text-[var(--muted)]">{{ t('iftar.ramadanOnlyBody') }}</p>
        <Button v-if="session.flags.demo" size="sm" @click="enableDemoRamadan">
          {{ t('today.demoPreviewButton') }}
        </Button>
      </Card>

      <template v-else>
        <!-- Sub-tabs: Nearby / My iftars -->
        <SegmentedTabs
          :model-value="tab"
          :options="[
            { value: 'nearby', label: t('iftar.nearby.nearbyTab') },
            {
              value: 'mine',
              label: t('iftar.nearby.mineTab'),
              dot: session.unseenIftarUpdates > 0,
            },
          ]"
          @update:model-value="(val) => (tab = val as 'nearby' | 'mine')"
        />

        <!-- NEARBY -->
        <template v-if="tab === 'nearby'">
          <Card v-if="!searchCoords" class="space-y-3">
            <p class="text-sm text-[var(--text)]">{{ t('iftar.nearby.findPrompt') }}</p>
            <div class="flex flex-wrap gap-2">
              <Button size="sm" :disabled="locating" @click="useDeviceLocation">
                <IconCrosshair class="h-4 w-4" />
                <span>{{ locating ? t('prayer.locating') : t('iftar.findAction') }}</span>
              </Button>
              <Button size="sm" variant="secondary" @click="citySheetOpen = true">
                <IconMapPin class="h-4 w-4 text-[var(--accent)]" />
                <span>{{ t('iftar.nearby.pickCityInstead') }}</span>
              </Button>
            </div>
            <p v-if="locationError" class="text-xs text-[var(--danger)]">{{ locationError }}</p>
          </Card>

          <template v-else>
            <!-- Location trigger & List/Map toggle -->
            <div class="flex flex-wrap items-center justify-between gap-2">
              <button
                type="button"
                class="press-row inline-flex min-h-[44px] max-w-[60%] items-center gap-1.5 rounded-[14px] border border-[var(--hairline)] bg-[var(--surface)] px-3 text-xs font-semibold text-[var(--text)]"
                @click="citySheetOpen = true"
              >
                <IconMapPin class="h-4 w-4 shrink-0 text-[var(--accent)]" />
                <span class="truncate">{{
                  locating
                    ? t('prayer.locating')
                    : (searchCoords.label ?? t('prayer.useMyLocation'))
                }}</span>
                <IconCaretDown class="h-3.5 w-3.5 shrink-0 text-[var(--muted)]" />
              </button>

              <div class="flex rounded-[14px] border border-[var(--hairline)] bg-[var(--bg)] p-1">
                <button
                  type="button"
                  :aria-pressed="viewMode === 'list'"
                  class="press-row inline-flex min-h-[44px] items-center gap-1.5 rounded-[10px] border px-3 text-xs font-semibold transition-colors"
                  :class="
                    viewMode === 'list'
                      ? 'border-[var(--hairline)] bg-[var(--surface)] text-[var(--text)] shadow-xs'
                      : 'border-transparent text-[var(--muted)] hover:text-[var(--text)]'
                  "
                  @click="viewMode = 'list'"
                >
                  <IconList class="h-4 w-4" />
                  <span>{{ t('iftar.nearby.mapToggleList') }}</span>
                </button>
                <button
                  type="button"
                  :aria-pressed="viewMode === 'map'"
                  class="press-row inline-flex min-h-[44px] items-center gap-1.5 rounded-[10px] border px-3 text-xs font-semibold transition-colors"
                  :class="
                    viewMode === 'map'
                      ? 'border-[var(--hairline)] bg-[var(--surface)] text-[var(--text)] shadow-xs'
                      : 'border-transparent text-[var(--muted)] hover:text-[var(--text)]'
                  "
                  @click="viewMode = 'map'"
                >
                  <IconMapTrifold class="h-4 w-4" />
                  <span>{{ t('iftar.nearby.mapToggleMap') }}</span>
                </button>
              </div>
            </div>

            <p v-if="locationError" class="text-xs text-[var(--danger)]">{{ locationError }}</p>

            <!-- Compact filter bar: Day + Audience pickers + Hide unavailable -->
            <div class="space-y-2">
              <div class="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  class="press-row flex min-h-[44px] items-center justify-between gap-2 rounded-[14px] border border-[var(--hairline)] bg-[var(--surface)] px-3 text-xs font-semibold text-[var(--text)]"
                  @click="daySheetOpen = true"
                >
                  <span class="truncate tabular-nums">{{ selectedDayLabel }}</span>
                  <IconCaretDown class="h-3.5 w-3.5 shrink-0 text-[var(--muted)]" />
                </button>

                <button
                  type="button"
                  class="press-row flex min-h-[44px] items-center justify-between gap-2 rounded-[14px] border px-3 text-xs font-semibold"
                  :class="
                    audienceFilter !== 'all'
                      ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
                      : 'border-[var(--hairline)] bg-[var(--surface)] text-[var(--text)]'
                  "
                  @click="audienceSheetOpen = true"
                >
                  <span class="truncate">{{
                    audienceFilter === 'all'
                      ? t('iftar.nearby.allAudiences')
                      : t(`iftar.audiences.${audienceFilter}`)
                  }}</span>
                  <IconCaretDown class="h-3.5 w-3.5 shrink-0 text-[var(--muted)]" />
                </button>
              </div>

              <div
                class="flex items-center justify-between gap-3 rounded-[14px] border border-[var(--hairline)] bg-[var(--surface)] px-3.5 py-1"
              >
                <span class="text-xs font-medium text-[var(--muted)]">{{
                  t('iftar.nearby.hideIneligible')
                }}</span>
                <Switch
                  :model-value="hideUnavailable"
                  :label="t('iftar.nearby.hideIneligible')"
                  @update:model-value="(val) => (hideUnavailable = val)"
                />
              </div>
            </div>

            <p
              v-if="session.flags.demo && session.settings?.ramadanPreviewDay"
              class="text-xs text-[var(--muted)]"
            >
              {{ t('iftar.nearby.demoExplain') }}
            </p>

            <div v-if="loadingNearby" class="space-y-3">
              <Skeleton class="h-32 w-full rounded-[20px]" />
              <Skeleton class="h-32 w-full rounded-[20px]" />
            </div>

            <Card v-else-if="filteredNearby.length === 0" class="py-7 text-center space-y-3">
              <div
                class="mx-auto inline-flex h-11 w-11 items-center justify-center rounded-full bg-[var(--accent-soft)] text-[var(--accent)]"
              >
                <IconForkKnife class="h-5 w-5" />
              </div>
              <p class="text-sm font-medium text-[var(--muted)]">{{ t('iftar.nearby.empty') }}</p>
              <div class="flex flex-wrap justify-center gap-2">
                <Button
                  v-if="audienceFilter !== 'all' || hideUnavailable"
                  size="sm"
                  variant="secondary"
                  @click="
                    () => {
                      audienceFilter = 'all'
                      hideUnavailable = false
                    }
                  "
                >
                  {{ t('iftar.nearby.resetFilters') }}
                </Button>
                <Button size="sm" @click="router.push('/iftar/host')">
                  <IconPlus class="h-4 w-4" />
                  <span>{{ t('iftar.hostAction') }}</span>
                </Button>
              </div>
            </Card>

            <div v-else-if="viewMode === 'map'" class="h-72 w-full">
              <IftarNearbyMap
                :center-lat="searchCoords.lat"
                :center-lon="searchCoords.lon"
                :iftars="filteredNearby"
                @select="openDetail"
              />
            </div>

            <div v-else class="space-y-3">
              <IftarCard
                v-for="item in filteredNearby"
                :key="item.id"
                :iftar="item"
                @select="openDetail"
              />
            </div>
          </template>
        </template>

        <!-- MY IFTARS -->
        <template v-else>
          <div v-if="loadingMine" class="space-y-3">
            <Skeleton class="h-28 w-full rounded-[20px]" />
          </div>
          <div v-else class="space-y-5">
            <section class="space-y-2.5">
              <h2 class="text-sm font-semibold uppercase tracking-wide text-[var(--muted)]">
                {{ t('iftar.mine.hosting') }}
              </h2>
              <Card v-if="mineData.hosting.length === 0" class="py-6 text-center space-y-3">
                <div
                  class="mx-auto inline-flex h-10 w-10 items-center justify-center rounded-full bg-[var(--accent-soft)] text-[var(--accent)]"
                >
                  <IconForkKnife class="h-5 w-5" />
                </div>
                <p class="text-sm text-[var(--muted)]">{{ t('iftar.mine.emptyHosting') }}</p>
                <Button size="sm" @click="router.push('/iftar/host')">
                  <IconPlus class="h-4 w-4" />
                  <span>{{ t('iftar.hostAction') }}</span>
                </Button>
              </Card>
              <div v-else class="space-y-3">
                <IftarCard
                  v-for="item in mineData.hosting"
                  :key="item.id"
                  :iftar="item"
                  @select="openDetail"
                />
              </div>
            </section>

            <section class="space-y-2.5">
              <h2 class="text-sm font-semibold uppercase tracking-wide text-[var(--muted)]">
                {{ t('iftar.mine.requested') }}
              </h2>
              <Card v-if="mineData.requested.length === 0" class="py-6 text-center space-y-3">
                <div
                  class="mx-auto inline-flex h-10 w-10 items-center justify-center rounded-full bg-[var(--accent-soft)] text-[var(--accent)]"
                >
                  <IconMapPin class="h-5 w-5" />
                </div>
                <p class="text-sm text-[var(--muted)]">{{ t('iftar.mine.emptyRequested') }}</p>
                <Button size="sm" variant="secondary" @click="tab = 'nearby'">
                  {{ t('iftar.findAction') }}
                </Button>
              </Card>
              <div v-else class="space-y-3">
                <IftarCard
                  v-for="item in mineData.requested"
                  :key="item.id"
                  :iftar="item"
                  @select="openDetail"
                />
              </div>
            </section>

            <section v-if="mineData.past.length > 0" class="space-y-2.5">
              <h2 class="text-sm font-semibold uppercase tracking-wide text-[var(--muted)]">
                {{ t('iftar.mine.past') }}
              </h2>
              <div class="space-y-3">
                <IftarCard
                  v-for="item in mineData.past"
                  :key="item.id"
                  :iftar="item"
                  @select="openDetail"
                />
              </div>
            </section>
          </div>
        </template>
      </template>
    </template>

    <CityPickerSheet
      v-model:open="citySheetOpen"
      :selected-label="searchCoords?.label"
      :locating="locating"
      :location-error="locationError"
      @select="pickCity"
      @use-location="useDeviceLocation"
    />

    <Dialog v-model:open="daySheetOpen" :sheet="true" :title="t('iftar.form.dateLabel')">
      <div class="max-h-72 divide-y divide-[var(--hairline)] overflow-y-auto overscroll-contain">
        <button
          v-for="opt in dayOptions"
          :key="opt.date"
          type="button"
          class="press-row flex min-h-[48px] w-full items-center justify-between gap-2 px-2 py-2.5 text-start text-sm"
          :class="
            selectedDate === opt.date
              ? 'font-semibold text-[var(--accent)]'
              : 'font-medium text-[var(--text)]'
          "
          @click="
            () => {
              selectedDate = opt.date
              daySheetOpen = false
            }
          "
        >
          <span class="tabular-nums">{{ t('ramadan.dayLabel', { day: opt.hijriDay }) }}</span>
          <span class="flex items-center gap-2 text-xs text-[var(--muted)] tabular-nums">
            <span dir="ltr">{{ opt.date }}</span>
            <IconCheck v-if="selectedDate === opt.date" class="h-4 w-4 text-[var(--accent)]" />
          </span>
        </button>
      </div>
    </Dialog>

    <Dialog v-model:open="audienceSheetOpen" :sheet="true" :title="t('iftar.form.audienceLabel')">
      <div class="divide-y divide-[var(--hairline)]">
        <button
          type="button"
          class="press-row flex min-h-[50px] w-full items-center justify-between gap-3 px-2 py-2.5 text-start text-sm"
          :class="
            audienceFilter === 'all'
              ? 'font-semibold text-[var(--accent)]'
              : 'font-medium text-[var(--text)]'
          "
          @click="
            () => {
              audienceFilter = 'all'
              audienceSheetOpen = false
            }
          "
        >
          <span>{{ t('iftar.nearby.allAudiences') }}</span>
          <IconCheck v-if="audienceFilter === 'all'" class="h-4 w-4 text-[var(--accent)]" />
        </button>
        <button
          v-for="aud in IFTAR_AUDIENCES"
          :key="aud"
          type="button"
          class="press-row flex min-h-[50px] w-full items-center justify-between gap-3 px-2 py-2.5 text-start text-sm"
          :class="
            audienceFilter === aud
              ? 'font-semibold text-[var(--accent)]'
              : 'font-medium text-[var(--text)]'
          "
          @click="
            () => {
              audienceFilter = aud
              audienceSheetOpen = false
            }
          "
        >
          <span>{{ t(`iftar.audiences.${aud}`) }}</span>
          <IconCheck v-if="audienceFilter === aud" class="h-4 w-4 text-[var(--accent)]" />
        </button>
      </div>
    </Dialog>
  </div>
</template>
