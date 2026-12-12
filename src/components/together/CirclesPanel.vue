<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute, useRouter } from 'vue-router'
import { toast } from 'vue-sonner'
import IconArrowCounterClockwise from '~icons/ph/arrow-counter-clockwise'
import IconCaretLeft from '~icons/ph/caret-left'
import IconCaretRight from '~icons/ph/caret-right'
import IconCheck from '~icons/ph/check'
import IconCheckCircle from '~icons/ph/check-circle'
import IconCrosshair from '~icons/ph/crosshair'
import IconFlag from '~icons/ph/flag'
import IconHandsClapping from '~icons/ph/hands-clapping'
import IconHandsClappingFill from '~icons/ph/hands-clapping-fill'
import IconMapPin from '~icons/ph/map-pin'
import IconPlus from '~icons/ph/plus'
import IconShareNetwork from '~icons/ph/share-network'
import IconTrash from '~icons/ph/trash'
import IconUsersThree from '~icons/ph/users-three'
import { CIRCLE_PURPOSES, ENCOURAGEMENT_PHRASES, type EncouragementPhrase } from '@shared/circles'
import type { CityPreset } from '@shared/cities'
import type {
  CircleDetailResponse,
  CircleNearbyItem,
  CirclePurpose,
  CircleSummary,
} from '@shared/types'
import CityPickerSheet from '@/components/iftar/CityPickerSheet.vue'
import Badge from '@/components/ui/Badge.vue'
import Button from '@/components/ui/Button.vue'
import Card from '@/components/ui/Card.vue'
import Dialog from '@/components/ui/Dialog.vue'
import Progress from '@/components/ui/Progress.vue'
import ShareCardSheet from '@/components/ui/ShareCardSheet.vue'
import Skeleton from '@/components/ui/Skeleton.vue'
import Switch from '@/components/ui/Switch.vue'
import { ApiClientError, apiRequest } from '@/lib/api'
import type { ShareCardSpec } from '@/lib/shareCard'
import { useSessionStore } from '@/stores/session'

const { t } = useI18n()
const route = useRoute()
const router = useRouter()
const session = useSessionStore()

const loadingList = ref(true)
const circles = ref<CircleSummary[]>([])
const activeCircle = ref<CircleDetailResponse | null>(null)
const loadingDetail = ref(false)

const createOpen = ref(false)
const createName = ref('')
const createPurpose = ref<CirclePurpose>('friends')
const creating = ref(false)

const editName = ref('')
const savingEdit = ref(false)
const busy = ref(false)
const shareOpen = ref(false)

const nearbyCircles = ref<CircleNearbyItem[] | null>(null)
const loadingNearby = ref(false)
const nearbyError = ref('')
const nearbyCitySheetOpen = ref(false)
const nearbyCityLabel = ref(session.settings?.prayerCity ?? '')

const CIRCLE_COUNT_KEY = 'tazkiyah_circle_count'
const expectedCircleSkeletons = ref(
  typeof localStorage !== 'undefined'
    ? Math.max(1, Math.min(3, Number(localStorage.getItem(CIRCLE_COUNT_KEY) ?? '1') || 1))
    : 1,
)

async function fetchCircles(): Promise<void> {
  if (!session.isAuthenticated) return
  loadingList.value = true
  try {
    const res = await apiRequest<{ circles: CircleSummary[] }>('/circles')
    circles.value = res.circles
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(CIRCLE_COUNT_KEY, String(res.circles.length))
    }
  } catch {
    circles.value = []
  } finally {
    loadingList.value = false
  }
}

async function openCircle(id: number): Promise<void> {
  loadingDetail.value = true
  void router.replace({ query: { ...route.query, section: 'circles', circle: String(id) } })
  try {
    const res = await apiRequest<{ circle: CircleDetailResponse }>(`/circles/${id}`)
    activeCircle.value = res.circle
    editName.value = res.circle.name
  } catch {
    activeCircle.value = null
  } finally {
    loadingDetail.value = false
  }
}

function closeDetail(): void {
  activeCircle.value = null
  const nextQuery = { ...route.query }
  delete nextQuery.circle
  void router.replace({ query: nextQuery })
  void fetchCircles()
}

async function createCircle(): Promise<void> {
  if (creating.value) return
  creating.value = true
  try {
    const res = await apiRequest<{ circle: CircleDetailResponse }>('/circles', {
      method: 'POST',
      body: JSON.stringify({ name: createName.value.trim(), purpose: createPurpose.value }),
    })
    createOpen.value = false
    createName.value = ''
    activeCircle.value = res.circle
    editName.value = res.circle.name
    void fetchCircles()
  } catch (err) {
    toast.error(err instanceof ApiClientError ? err.message : t('circles.createFailed'))
  } finally {
    creating.value = false
  }
}

const circleInviteUrl = computed(() =>
  activeCircle.value?.inviteCode && typeof window !== 'undefined'
    ? `${window.location.origin}/join/${activeCircle.value.inviteCode}`
    : '',
)

const circleShareSpec = computed<ShareCardSpec | null>(() => {
  if (!shareOpen.value || !activeCircle.value) return null
  const h = session.dates?.hijri
  const dateLabel = h ? `${h.day} ${t(`hijriMonths.${h.monthKey}`)} ${h.year}` : ''
  return {
    kind: 'circle',
    lang: session.user?.lang ?? 'en',
    brand: t('welcome.title'),
    tagline: t('app.tagline'),
    dateLabel,
    circleName: activeCircle.value.name,
    purposeLabel: t(`circles.purposes.${activeCircle.value.purpose}`),
    memberText: t('circles.memberCount', activeCircle.value.memberCount),
    weeklyLabel: t('circles.weeklyGoalLabel'),
    weeklyXp: activeCircle.value.weeklyXp,
    weeklyGoal: activeCircle.value.weeklyGoal,
    ctaHint: t('circles.shareText', { name: activeCircle.value.name }),
    footerUrl: circleInviteUrl.value,
  }
})

function shareInvite(): void {
  if (!activeCircle.value?.inviteCode) return
  shareOpen.value = true
}

async function rotateInvite(): Promise<void> {
  if (!activeCircle.value || busy.value) return
  busy.value = true
  try {
    const res = await apiRequest<{ inviteCode: string }>(
      `/circles/${activeCircle.value.id}/invite`,
      { method: 'POST' },
    )
    activeCircle.value.inviteCode = res.inviteCode
    toast.success(t('circles.inviteResetToast'))
  } catch {
    toast.error(t('circles.actionFailed'))
  } finally {
    busy.value = false
  }
}

async function saveRename(): Promise<void> {
  if (!activeCircle.value || savingEdit.value) return
  savingEdit.value = true
  try {
    const res = await apiRequest<{ circle: CircleDetailResponse }>(
      `/circles/${activeCircle.value.id}`,
      {
        method: 'PATCH',
        body: JSON.stringify({ name: editName.value.trim() }),
      },
    )
    activeCircle.value = res.circle
    toast.success(t('circles.savedToast'))
  } catch (err) {
    toast.error(err instanceof ApiClientError ? err.message : t('circles.actionFailed'))
  } finally {
    savingEdit.value = false
  }
}

async function removeMember(uid: number): Promise<void> {
  if (!activeCircle.value || busy.value) return
  busy.value = true
  try {
    await apiRequest(`/circles/${activeCircle.value.id}/members/${uid}`, { method: 'DELETE' })
    await openCircle(activeCircle.value.id)
  } catch {
    toast.error(t('circles.actionFailed'))
  } finally {
    busy.value = false
  }
}

async function leaveCircle(): Promise<void> {
  if (!activeCircle.value || busy.value) return
  busy.value = true
  try {
    await apiRequest(`/circles/${activeCircle.value.id}/leave`, { method: 'POST' })
    toast.success(t('circles.leftToast'))
    closeDetail()
  } catch {
    toast.error(t('circles.actionFailed'))
  } finally {
    busy.value = false
  }
}

async function resolveDeviceCoords(): Promise<{ lat: number; lon: number } | null> {
  if (session.settings?.prayerLat != null && session.settings?.prayerLon != null) {
    return { lat: session.settings.prayerLat, lon: session.settings.prayerLon }
  }
  if (!('geolocation' in navigator)) return null
  return new Promise((resolve) => {
    navigator.geolocation.getCurrentPosition(
      (pos) => resolve({ lat: pos.coords.latitude, lon: pos.coords.longitude }),
      () => resolve(null),
      { enableHighAccuracy: false, timeout: 8000, maximumAge: 300_000 },
    )
  })
}

async function toggleDiscoverable(next: boolean): Promise<void> {
  if (!activeCircle.value || busy.value) return
  busy.value = true
  try {
    if (!next) {
      await apiRequest(`/circles/${activeCircle.value.id}/nearby`, {
        method: 'PUT',
        body: JSON.stringify({ on: false }),
      })
      activeCircle.value.discoverable = false
    } else {
      const coords = await resolveDeviceCoords()
      if (!coords) {
        toast.error(t('prayer.locationError'))
        return
      }
      await apiRequest(`/circles/${activeCircle.value.id}/nearby`, {
        method: 'PUT',
        body: JSON.stringify({ on: true, location: coords }),
      })
      activeCircle.value.discoverable = true
    }
    toast.success(t('circles.savedToast'))
  } catch (err) {
    toast.error(err instanceof ApiClientError ? err.message : t('circles.actionFailed'))
  } finally {
    busy.value = false
  }
}

async function handleJoinRequest(uid: number, action: 'approve' | 'decline'): Promise<void> {
  if (!activeCircle.value || busy.value) return
  busy.value = true
  try {
    await apiRequest(`/circles/${activeCircle.value.id}/requests/${uid}/${action}`, {
      method: 'POST',
    })
    await openCircle(activeCircle.value.id)
  } catch (err) {
    toast.error(err instanceof ApiClientError ? err.message : t('circles.actionFailed'))
  } finally {
    busy.value = false
  }
}

async function fetchNearbyCirclesForCoords(lat: number, lon: number): Promise<void> {
  loadingNearby.value = true
  nearbyError.value = ''
  try {
    const qs = new URLSearchParams({ lat: String(lat), lon: String(lon) })
    const res = await apiRequest<{ circles: CircleNearbyItem[] }>(`/circles/nearby?${qs}`)
    nearbyCircles.value = res.circles
  } catch {
    nearbyError.value = t('circles.actionFailed')
  } finally {
    loadingNearby.value = false
  }
}

async function searchNearbyCircles(): Promise<void> {
  loadingNearby.value = true
  nearbyError.value = ''
  const coords = await resolveDeviceCoords()
  if (!coords) {
    loadingNearby.value = false
    nearbyError.value = t('prayer.locationError')
    return
  }
  nearbyCitySheetOpen.value = false
  await fetchNearbyCirclesForCoords(coords.lat, coords.lon)
}

function searchNearbyCirclesByCity(city: CityPreset): void {
  nearbyCityLabel.value = city.name
  void fetchNearbyCirclesForCoords(city.lat, city.lon)
}

const PHRASE_EMOJI: Record<EncouragementPhrase, string> = {
  keep_going: '💪',
  proud: '🌟',
  together: '🤝',
  streak: '🔥',
  missed_you: '🌱',
  barakallah: '✨',
  make_it_easy: '🤲',
  accept: '🕋',
}

const encourageTarget = ref<{ userId: number; name: string } | null>(null)
const encouraging = ref(false)

async function sendEncouragement(phraseId: EncouragementPhrase): Promise<void> {
  const circle = activeCircle.value
  const target = encourageTarget.value
  if (!circle || !target || encouraging.value) return
  encouraging.value = true
  try {
    await apiRequest(`/circles/${circle.id}/encourage`, {
      method: 'POST',
      body: { recipientId: target.userId, phraseId },
    })
    circle.members = circle.members.map((m) =>
      m.userId === target.userId ? { ...m, encouragedToday: true } : m,
    )
    toast.success(t('circles.encourageSent'))
    encourageTarget.value = null
  } catch (err) {
    const code = err instanceof ApiClientError ? err.code : ''
    toast.error(
      code === 'already_encouraged'
        ? t('circles.alreadyEncouraged')
        : code === 'inbox_full'
          ? t('circles.inboxFull')
          : t('circles.actionFailed'),
    )
    encourageTarget.value = null
  } finally {
    encouraging.value = false
  }
}

const reportTarget = ref<CircleNearbyItem | null>(null)
const reporting = ref(false)

async function reportNearby(): Promise<void> {
  const target = reportTarget.value
  if (!target || reporting.value) return
  reporting.value = true
  try {
    await apiRequest(`/circles/${target.id}/report`, { method: 'POST' })
    nearbyCircles.value = nearbyCircles.value?.filter((c) => c.id !== target.id) ?? null
    toast.success(t('circles.reported'))
    reportTarget.value = null
  } catch {
    toast.error(t('circles.actionFailed'))
  } finally {
    reporting.value = false
  }
}

async function askToJoinNearby(circleId: number): Promise<void> {
  try {
    await apiRequest(`/circles/${circleId}/request`, { method: 'POST' })
    if (nearbyCircles.value) {
      nearbyCircles.value = nearbyCircles.value.map((c) =>
        c.id === circleId ? { ...c, requested: true } : c,
      )
    }
  } catch (err) {
    toast.error(err instanceof ApiClientError ? err.message : t('circles.joinFailed'))
  }
}

watch(
  () => route.query.circle,
  (val) => {
    const id = Number(val)
    if (Number.isInteger(id) && id > 0) {
      if (activeCircle.value?.id !== id) {
        void openCircle(id)
      }
    } else {
      activeCircle.value = null
    }
  },
)

onMounted(() => {
  void fetchCircles()
  const initialId = Number(route.query.circle)
  if (Number.isInteger(initialId) && initialId > 0) {
    void openCircle(initialId)
  }
})
</script>

<template>
  <div class="space-y-4">
    <!-- Detail view -->
    <template v-if="loadingDetail">
      <Skeleton class="h-32 w-full rounded-[20px]" />
      <Skeleton class="h-52 w-full rounded-[20px]" />
    </template>

    <div v-else-if="activeCircle" class="space-y-4">
      <div class="flex items-center justify-between gap-2">
        <button
          type="button"
          class="-ms-2 inline-flex min-h-[44px] items-center gap-1.5 rounded-full px-2 text-sm font-semibold text-[var(--accent)]"
          @click="closeDetail"
        >
          <IconCaretLeft class="h-4 w-4 rtl:rotate-180" />
          <span>{{ t('circles.backToList') }}</span>
        </button>
        <Button size="sm" variant="secondary" :disabled="busy" @click="leaveCircle">
          {{ t('circles.leaveAction') }}
        </Button>
      </div>

      <!-- Cooperative goal card -->
      <Card class="space-y-3">
        <div class="flex items-start justify-between gap-2">
          <div>
            <Badge tone="accent">{{ t(`circles.purposes.${activeCircle.purpose}`) }}</Badge>
            <h2 class="mt-1.5 text-lg font-bold text-[var(--text)]">{{ activeCircle.name }}</h2>
          </div>
          <span class="text-xs font-medium text-[var(--muted)]">
            {{ t('circles.memberCount', activeCircle.memberCount) }}
          </span>
        </div>

        <div class="space-y-1.5">
          <div class="flex items-center justify-between text-xs font-semibold tabular-nums">
            <span class="text-[var(--muted)]">{{ t('circles.weeklyGoalLabel') }}</span>
            <span>{{ activeCircle.weeklyXp }} / {{ activeCircle.weeklyGoal }}</span>
          </div>
          <Progress
            :value="activeCircle.weeklyXp"
            :max="Math.max(1, activeCircle.weeklyGoal)"
            :label="t('circles.weeklyGoalLabel')"
          />
        </div>
      </Card>

      <!-- Owner invite & rename controls -->
      <Card v-if="activeCircle.isOwner" class="space-y-3">
        <p class="text-xs font-semibold uppercase tracking-wide text-[var(--muted)]">
          {{ t('circles.ownerTools') }}
        </p>

        <div class="flex items-center gap-2">
          <Button size="sm" class="flex-1" @click="shareInvite">
            <IconShareNetwork class="h-4 w-4" />
            <span>{{ t('circles.shareInvite') }}</span>
          </Button>
          <Button
            size="sm"
            variant="secondary"
            :aria-label="t('circles.resetInvite')"
            :disabled="busy"
            @click="rotateInvite"
          >
            <IconArrowCounterClockwise class="h-4 w-4" />
          </Button>
        </div>

        <form class="flex items-center gap-2" @submit.prevent="saveRename">
          <input
            v-model="editName"
            type="text"
            minlength="2"
            maxlength="32"
            enterkeyhint="done"
            :aria-label="t('circles.nameLabel')"
            class="min-h-[44px] min-w-0 flex-1 rounded-[12px] border border-[var(--hairline)] bg-[var(--bg)] px-3 text-base text-[var(--text)] focus-visible:border-[var(--accent)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]/25"
          />
          <Button type="submit" size="sm" variant="secondary" :disabled="savingEdit">
            {{ t('ramadan.khatmSavePages') }}
          </Button>
        </form>

        <div
          v-if="activeCircle.purpose !== 'family'"
          class="flex items-center justify-between gap-3 pt-1"
        >
          <div class="min-w-0">
            <p class="text-sm font-medium text-[var(--text)]">
              {{ t('circles.discoverableLabel') }}
            </p>
            <p class="text-xs text-[var(--muted)]">{{ t('circles.discoverableHint') }}</p>
          </div>
          <Switch
            :model-value="activeCircle.discoverable"
            :label="t('circles.discoverableLabel')"
            :disabled="busy"
            @update:model-value="toggleDiscoverable"
          />
        </div>
      </Card>

      <!-- Pending join requests (owner only) -->
      <Card
        v-if="activeCircle.isOwner && activeCircle.pendingRequests.length > 0"
        class="space-y-2.5"
      >
        <p class="text-xs font-semibold uppercase tracking-wide text-[var(--muted)]">
          {{ t('circles.pendingRequestsTitle') }}
        </p>
        <div
          v-for="req in activeCircle.pendingRequests"
          :key="req.userId"
          class="flex items-center justify-between gap-2 pt-1"
        >
          <span
            dir="auto"
            class="min-w-0 flex-1 truncate text-sm font-semibold text-[var(--text)]"
            >{{ req.name }}</span
          >
          <div class="flex shrink-0 items-center gap-1.5">
            <Button size="sm" :disabled="busy" @click="handleJoinRequest(req.userId, 'approve')">
              {{ t('circles.approveAction') }}
            </Button>
            <Button
              size="sm"
              variant="secondary"
              :disabled="busy"
              @click="handleJoinRequest(req.userId, 'decline')"
            >
              {{ t('circles.declineAction') }}
            </Button>
          </div>
        </div>
      </Card>

      <!-- Encouragement received today -->
      <Card
        v-if="activeCircle.encouragements.length > 0"
        class="taz-pop space-y-2 border-[var(--gold)]/35 bg-[var(--gold)]/8"
      >
        <p class="text-xs font-semibold uppercase tracking-wide text-[var(--gold)]">
          {{ t('circles.forYouToday') }}
        </p>
        <ul class="space-y-1.5">
          <li
            v-for="(e, i) in activeCircle.encouragements"
            :key="i"
            class="flex items-baseline gap-2 text-sm text-[var(--text)]"
          >
            <span aria-hidden="true">{{ PHRASE_EMOJI[e.phraseId] }}</span>
            <span class="min-w-0">
              <span class="font-semibold">{{ t(`circles.phrases.${e.phraseId}`) }}</span>
              <span dir="auto" class="text-xs text-[var(--muted)]">
                · {{ t('circles.fromName', { name: e.fromName }) }}</span
              >
            </span>
          </li>
        </ul>
      </Card>

      <!-- Members board -->
      <Card class="divide-y divide-[var(--hairline)] p-0 overflow-hidden">
        <div
          v-for="m in activeCircle.members"
          :key="m.userId"
          class="flex items-center justify-between gap-3 px-4 py-3"
          :class="m.isMe ? 'bg-[var(--accent)]/10' : ''"
        >
          <div class="flex min-w-0 items-center gap-3">
            <span
              class="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[var(--bg)] text-xs font-bold tabular-nums text-[var(--muted)]"
            >
              {{ m.rank }}
            </span>
            <div class="min-w-0">
              <div class="flex items-center gap-1.5">
                <p dir="auto" class="truncate text-sm font-semibold text-[var(--text)]">
                  {{ m.name }}
                </p>
                <IconCheckCircle
                  v-if="m.doneToday"
                  class="h-4 w-4 shrink-0 text-[var(--accent)]"
                  :aria-label="t('circles.doneToday')"
                />
              </div>
              <p v-if="m.isOwner" class="text-[11px] font-medium text-[var(--accent)]">
                {{ t('circles.ownerTag') }}
              </p>
            </div>
          </div>

          <div class="flex shrink-0 items-center gap-2">
            <span class="text-sm font-bold tabular-nums text-[var(--text)]">
              {{ t('learn.xpValue', { n: m.weeklyXp }) }}
            </span>
            <button
              v-if="!m.isMe"
              type="button"
              :aria-label="
                m.encouragedToday ? t('circles.encouragedToday') : t('circles.encourage')
              "
              :title="m.encouragedToday ? t('circles.encouragedToday') : t('circles.encourage')"
              :disabled="m.encouragedToday || m.inboxFull"
              class="inline-flex h-11 w-11 items-center justify-center rounded-full text-[var(--accent)] transition-transform hover:bg-[var(--accent)]/10 active:scale-95 disabled:opacity-100"
              :class="!m.encouragedToday && m.inboxFull ? 'text-[var(--muted)] opacity-50' : ''"
              @click="encourageTarget = { userId: m.userId, name: m.name }"
            >
              <IconHandsClappingFill v-if="m.encouragedToday" class="h-5 w-5" />
              <IconHandsClapping v-else class="h-5 w-5" />
            </button>
            <button
              v-if="activeCircle.isOwner && !m.isMe"
              type="button"
              :aria-label="t('circles.removeMember')"
              :disabled="busy"
              class="inline-flex h-11 w-11 items-center justify-center rounded-full text-[var(--danger)] hover:bg-[var(--danger)]/10"
              @click="removeMember(m.userId)"
            >
              <IconTrash class="h-4 w-4" />
            </button>
          </div>
        </div>
      </Card>
    </div>

    <!-- List view -->
    <template v-else>
      <div v-if="loadingList" class="space-y-3">
        <Skeleton
          v-for="i in expectedCircleSkeletons"
          :key="i"
          class="h-[108px] w-full rounded-[20px]"
        />
      </div>

      <Card v-else-if="circles.length === 0" class="space-y-2 py-7 text-center">
        <span
          class="mx-auto flex h-12 w-12 items-center justify-center rounded-[14px] bg-[var(--accent-soft)] text-[var(--accent)]"
        >
          <IconUsersThree class="h-6 w-6" />
        </span>
        <p class="pt-1 text-base font-bold text-[var(--text)]">{{ t('circles.emptyTitle') }}</p>
        <p class="mx-auto max-w-[300px] text-sm text-[var(--muted)]">
          {{ t('circles.emptyBody') }}
        </p>
        <p class="text-xs text-[var(--muted)]">{{ t('circles.listSubtitle') }}</p>
        <div class="pt-2">
          <Button @click="createOpen = true">
            <IconPlus class="h-4 w-4" />
            <span>{{ t('circles.createAction') }}</span>
          </Button>
        </div>
      </Card>

      <div v-else class="space-y-3">
        <button
          v-for="circle in circles"
          :key="circle.id"
          type="button"
          class="block w-full text-start"
          @click="openCircle(circle.id)"
        >
          <Card class="press-row space-y-2.5 transition-colors hover:border-[var(--accent)]/40">
            <div class="flex items-center justify-between gap-2">
              <div class="min-w-0">
                <div class="flex min-w-0 items-center gap-2">
                  <p dir="auto" class="min-w-0 truncate text-base font-bold text-[var(--text)]">
                    {{ circle.name }}
                  </p>
                  <Badge tone="neutral">{{ t(`circles.purposes.${circle.purpose}`) }}</Badge>
                </div>
                <p class="mt-0.5 text-xs text-[var(--muted)]">
                  {{ t('circles.memberCount', circle.memberCount) }}
                </p>
              </div>
              <IconCaretRight class="h-4 w-4 shrink-0 text-[var(--muted)] rtl:rotate-180" />
            </div>

            <div class="space-y-1">
              <div
                class="flex items-center justify-between text-xs tabular-nums text-[var(--muted)]"
              >
                <span>{{ t('circles.weeklyGoalLabel') }}</span>
                <span dir="ltr">{{ circle.weeklyXp }} / {{ circle.goal }}</span>
              </div>
              <Progress
                :value="circle.weeklyXp"
                :max="Math.max(1, circle.goal)"
                :label="circle.name"
              />
            </div>
          </Card>
        </button>

        <button
          type="button"
          class="press-row flex min-h-[56px] w-full items-center justify-center gap-2 rounded-[20px] border border-dashed border-[var(--accent)]/45 text-sm font-semibold text-[var(--accent)] transition-colors hover:bg-[var(--accent-soft)]"
          @click="createOpen = true"
        >
          <IconPlus class="h-4 w-4" />
          <span>{{ t('circles.createAction') }}</span>
        </button>
      </div>

      <!-- Find circles nearby -->
      <Card class="space-y-3">
        <div class="min-w-0">
          <h2 class="text-sm font-bold text-[var(--text)]">{{ t('circles.nearbyTitle') }}</h2>
          <p class="mt-0.5 text-xs text-[var(--muted)]">{{ t('circles.nearbyHint') }}</p>
        </div>
        <div class="grid gap-2 min-[420px]:grid-cols-2">
          <Button
            size="sm"
            variant="secondary"
            class="w-full"
            :disabled="loadingNearby"
            @click="searchNearbyCircles"
          >
            <IconCrosshair class="h-4 w-4 shrink-0 text-[var(--accent)]" />
            <span class="truncate">{{ t('circles.useLocationForNearby') }}</span>
          </Button>
          <Button
            size="sm"
            variant="secondary"
            class="w-full"
            :disabled="loadingNearby"
            @click="nearbyCitySheetOpen = true"
          >
            <IconMapPin class="h-4 w-4 shrink-0 text-[var(--accent)]" />
            <span class="truncate">{{ nearbyCityLabel || t('circles.pickCity') }}</span>
          </Button>
        </div>

        <p v-if="nearbyError" class="text-xs text-[var(--danger)]">{{ nearbyError }}</p>

        <template v-else-if="nearbyCircles !== null">
          <p v-if="nearbyCircles.length === 0" class="text-xs text-[var(--muted)]">
            {{ t('circles.nearbyEmpty') }}
          </p>
          <div v-else class="divide-y divide-[var(--hairline)]">
            <div
              v-for="item in nearbyCircles"
              :key="item.id"
              class="flex items-center justify-between gap-3 py-2.5 first:pt-0 last:pb-0"
            >
              <div class="min-w-0 flex-1">
                <div class="flex min-w-0 items-center gap-1.5">
                  <p dir="auto" class="min-w-0 truncate text-sm font-semibold text-[var(--text)]">
                    {{ item.name }}
                  </p>
                  <Badge tone="neutral">{{ t(`circles.purposes.${item.purpose}`) }}</Badge>
                </div>
                <p class="text-xs text-[var(--muted)]">
                  {{ t('circles.memberCount', item.memberCount) }} ·
                  {{ t('circles.distanceKm', { km: item.distanceKm }) }}
                </p>
              </div>

              <Badge v-if="item.alreadyMember" tone="accent">{{ t('circles.openBoard') }}</Badge>
              <Badge v-else-if="item.requested" tone="neutral">{{
                t('circles.requestedBadge')
              }}</Badge>
              <Button v-else size="sm" class="shrink-0" @click="askToJoinNearby(item.id)">
                {{ t('circles.askToJoin') }}
              </Button>
              <button
                v-if="!item.alreadyMember"
                type="button"
                :aria-label="t('circles.report')"
                :title="t('circles.report')"
                class="-me-2 inline-flex h-11 w-9 shrink-0 items-center justify-center rounded-full text-[var(--muted)] hover:text-[var(--danger)]"
                @click="reportTarget = item"
              >
                <IconFlag class="h-4 w-4" />
              </button>
            </div>
          </div>
        </template>
      </Card>
    </template>

    <!-- Encourage a member -->
    <Dialog
      :open="encourageTarget !== null"
      :sheet="true"
      :title="t('circles.encourageTitle', { name: encourageTarget?.name ?? '' })"
      @update:open="(v) => !v && (encourageTarget = null)"
    >
      <p class="mb-3 text-xs text-[var(--muted)]">{{ t('circles.encourageHint') }}</p>
      <div class="grid grid-cols-2 gap-2">
        <button
          v-for="phrase in ENCOURAGEMENT_PHRASES"
          :key="phrase"
          type="button"
          :disabled="encouraging"
          class="flex min-h-[56px] items-center gap-2 rounded-[14px] border border-[var(--hairline)] bg-[var(--surface)] px-3 py-2 text-start text-sm font-medium text-[var(--text)] transition-transform hover:border-[var(--accent)] active:scale-[0.97] disabled:opacity-60"
          @click="sendEncouragement(phrase)"
        >
          <span aria-hidden="true" class="text-lg">{{ PHRASE_EMOJI[phrase] }}</span>
          <span class="min-w-0">{{ t(`circles.phrases.${phrase}`) }}</span>
        </button>
      </div>
    </Dialog>

    <!-- Report a nearby circle -->
    <Dialog
      :open="reportTarget !== null"
      :title="t('circles.reportTitle')"
      @update:open="(v) => !v && (reportTarget = null)"
    >
      <div class="space-y-4">
        <p dir="auto" class="text-sm font-semibold text-[var(--text)]">{{ reportTarget?.name }}</p>
        <p class="text-sm text-[var(--muted)]">{{ t('circles.reportBody') }}</p>
        <div class="flex justify-end gap-2">
          <Button variant="secondary" @click="reportTarget = null">{{ t('app.cancel') }}</Button>
          <Button variant="soft-danger" :disabled="reporting" @click="reportNearby">
            {{ t('circles.reportConfirm') }}
          </Button>
        </div>
      </div>
    </Dialog>

    <!-- Create circle dialog -->
    <Dialog v-model:open="createOpen" :sheet="true" :title="t('circles.createTitle')">
      <form class="space-y-4" @submit.prevent="createCircle">
        <div class="space-y-1.5">
          <label class="text-xs font-semibold text-[var(--muted)]">{{
            t('circles.nameLabel')
          }}</label>
          <input
            v-model="createName"
            type="text"
            required
            minlength="2"
            maxlength="32"
            enterkeyhint="done"
            :placeholder="t('circles.namePlaceholder')"
            class="min-h-[44px] w-full rounded-[12px] border border-[var(--hairline)] bg-[var(--bg)] px-3 text-base text-[var(--text)]"
          />
        </div>

        <div class="space-y-1.5">
          <p class="text-xs font-semibold text-[var(--muted)]">{{ t('circles.purposeLabel') }}</p>
          <div
            class="divide-y divide-[var(--hairline)] overflow-hidden rounded-[14px] border border-[var(--hairline)] bg-[var(--bg)]"
          >
            <button
              v-for="p in CIRCLE_PURPOSES"
              :key="p"
              type="button"
              class="press-row flex min-h-[48px] w-full items-center justify-between gap-3 px-3.5 py-2.5 text-start text-sm transition-colors"
              :class="
                createPurpose === p
                  ? 'bg-[var(--accent-soft)]/70 font-semibold text-[var(--accent)]'
                  : 'font-medium text-[var(--text)]'
              "
              @click="createPurpose = p"
            >
              <span>{{ t(`circles.purposes.${p}`) }}</span>
              <IconCheck v-if="createPurpose === p" class="h-4 w-4 shrink-0 text-[var(--accent)]" />
            </button>
          </div>
        </div>

        <Button
          type="submit"
          size="lg"
          class="w-full"
          :disabled="creating || createName.trim().length < 2"
        >
          <span
            v-if="creating"
            aria-hidden="true"
            class="h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent"
          />
          <span>{{ t('circles.createAction') }}</span>
        </Button>
      </form>
    </Dialog>

    <CityPickerSheet
      v-model:open="nearbyCitySheetOpen"
      :selected-label="nearbyCityLabel || undefined"
      :locating="loadingNearby"
      :location-error="nearbyError"
      @select="searchNearbyCirclesByCity"
      @use-location="searchNearbyCircles"
    />

    <ShareCardSheet
      v-if="activeCircle"
      v-model:open="shareOpen"
      :spec="circleShareSpec"
      :share-title="activeCircle.name"
      :share-text="t('circles.shareText', { name: activeCircle.name })"
      :share-url="circleInviteUrl"
      :copied-message="t('circles.linkCopied')"
      file-name="tazkiyah-circle.png"
    />
  </div>
</template>
