<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute, useRouter } from 'vue-router'
import { toast } from 'vue-sonner'
import IconArrowSquareOut from '~icons/ph/arrow-square-out'
import IconCheck from '~icons/ph/check'
import IconCheckCircle from '~icons/ph/check-circle'
import IconClock from '~icons/ph/clock'
import IconFlag from '~icons/ph/flag'
import IconMapPin from '~icons/ph/map-pin'
import IconMinus from '~icons/ph/minus'
import IconPlus from '~icons/ph/plus'
import IconProhibit from '~icons/ph/prohibit'
import { IFTAR_GUEST_NOTES, IFTAR_REPORT_REASONS, MAX_PEOPLE_PER_REQUEST } from '@shared/iftar'
import type { IftarDetailResponse, IftarReportReason } from '@shared/types'
import IftarCard from '@/components/iftar/IftarCard.vue'
import SafetyTipsModal from '@/components/iftar/SafetyTipsModal.vue'
import SeekerKindModal from '@/components/iftar/SeekerKindModal.vue'
import Badge from '@/components/ui/Badge.vue'
import Button from '@/components/ui/Button.vue'
import Card from '@/components/ui/Card.vue'
import Dialog from '@/components/ui/Dialog.vue'
import Progress from '@/components/ui/Progress.vue'
import Skeleton from '@/components/ui/Skeleton.vue'
import { ApiClientError, apiRequest } from '@/lib/api'
import { useSessionStore } from '@/stores/session'

const { t } = useI18n()
const route = useRoute()
const router = useRouter()
const session = useSessionStore()

const iftarId = computed(() => String(route.params.id ?? ''))
const loading = ref(true)
const error = ref(false)
const detail = ref<IftarDetailResponse | null>(null)

const askOpen = ref(false)
const safetyOpen = ref(false)
const seekerOpen = ref(false)
const cancelOpen = ref(false)
const reportOpen = ref(false)
const reportGuestId = ref<number | null>(null)
const reportReason = ref<IftarReportReason>('inappropriate')
const blockOpen = ref(false)
const people = ref(1)
const guestNote = ref<string | null>(null)
const submitting = ref(false)
let demoPollTimer: ReturnType<typeof setTimeout> | null = null

function clearDemoPoll(): void {
  if (demoPollTimer) {
    clearTimeout(demoPollTimer)
    demoPollTimer = null
  }
}

function scheduleDemoPoll(ms: number | undefined): void {
  clearDemoPoll()
  if (ms === undefined) return
  const waitMs = Math.max(300, Math.min(10_000, ms + 250))
  demoPollTimer = setTimeout(async () => {
    await fetchDetail()
    if (detail.value?.myRequest?.status === 'accepted') {
      toast.success(t('iftar.accepted'))
      await session.checkIftarUpdates({ ack: false, showToast: false })
    }
  }, waitMs)
}

async function fetchDetail(): Promise<void> {
  loading.value = true
  error.value = false
  try {
    const res = await apiRequest<{ iftar: IftarDetailResponse }>(`/iftars/${iftarId.value}`)
    detail.value = res.iftar
    if (res.iftar.demo && res.iftar.myRequest?.status === 'pending') {
      scheduleDemoPoll(res.iftar.myRequest.demoAutoAcceptMs)
    } else {
      clearDemoPoll()
    }
  } catch {
    error.value = true
  } finally {
    loading.value = false
  }
}

onMounted(() => {
  void fetchDetail()
})

onUnmounted(() => {
  clearDemoPoll()
})

const maxPeople = computed(() =>
  Math.max(1, Math.min(MAX_PEOPLE_PER_REQUEST, detail.value?.seatsLeft ?? 1)),
)

const mapsUrl = computed(() => {
  if (!detail.value || detail.value.lat === undefined || detail.value.lon === undefined) {
    return '#'
  }
  const lat = detail.value.lat.toFixed(5)
  const lon = detail.value.lon.toFixed(5)
  const label = encodeURIComponent(detail.value.areaName)
  if (typeof navigator !== 'undefined') {
    const ua = navigator.userAgent
    if (/iPad|iPhone|iPod/i.test(ua)) {
      return `https://maps.apple.com/?ll=${lat},${lon}&q=${label}`
    }
    if (/Android/i.test(ua)) {
      return `geo:${lat},${lon}?q=${lat},${lon}(${label})`
    }
  }
  return `https://www.google.com/maps/search/?api=1&query=${lat},${lon}`
})

function openAskSheet(): void {
  const seenSafety =
    typeof localStorage !== 'undefined' &&
    localStorage.getItem('tazkiyah_safety_tips_seen_v1') === '1'
  if (!seenSafety) {
    safetyOpen.value = true
    return
  }
  if (!session.user?.seekerKind) {
    seekerOpen.value = true
    return
  }
  people.value = 1
  guestNote.value = null
  askOpen.value = true
}

function onSafetyDone(): void {
  if (!session.user?.seekerKind) {
    seekerOpen.value = true
    return
  }
  if (detail.value?.joinAllowed) {
    askOpen.value = true
  }
}

async function onSeekerDone(): Promise<void> {
  await fetchDetail()
  if (detail.value?.joinAllowed) {
    people.value = 1
    guestNote.value = null
    askOpen.value = true
  } else if (detail.value?.joinDisabledReason) {
    toast.error(t(`iftar.reasons.${detail.value.joinDisabledReason}`))
  }
}

async function submitRequest(): Promise<void> {
  if (!detail.value || submitting.value || !session.online) return
  submitting.value = true
  try {
    await apiRequest(`/iftars/${detail.value.id}/requests`, {
      method: 'POST',
      body: { people: people.value, note: guestNote.value },
    })
    askOpen.value = false
    toast.success(t('iftar.detail.requestSentToast'))
    await fetchDetail()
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

async function withdrawRequest(): Promise<void> {
  const reqId = detail.value?.myRequest?.id
  if (!reqId || submitting.value || !session.online) return
  submitting.value = true
  try {
    await apiRequest(`/iftar-requests/${reqId}/withdraw`, { method: 'POST' })
    toast.success(t('iftar.detail.withdrawnToast'))
    await fetchDetail()
  } finally {
    submitting.value = false
  }
}

async function hostAction(reqId: string, action: 'accept' | 'decline' | 'remove'): Promise<void> {
  if (!detail.value || submitting.value || !session.online) return
  submitting.value = true
  try {
    await apiRequest(`/iftars/${detail.value.id}/requests/${reqId}/${action}`, { method: 'POST' })
    await Promise.all([fetchDetail(), session.checkIftarUpdates({ ack: true, showToast: false })])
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

async function cancelIftar(): Promise<void> {
  if (!detail.value || submitting.value || !session.online) return
  submitting.value = true
  try {
    await apiRequest(`/iftars/${detail.value.id}/cancel`, { method: 'POST' })
    cancelOpen.value = false
    await fetchDetail()
  } finally {
    submitting.value = false
  }
}

function openReportDialog(guestId: number | null = null): void {
  reportGuestId.value = guestId
  reportReason.value = 'inappropriate'
  reportOpen.value = true
}

async function submitReport(): Promise<void> {
  if (!detail.value || detail.value.demo || submitting.value || !session.online) return
  submitting.value = true
  try {
    await apiRequest(`/iftars/${detail.value.id}/report`, {
      method: 'POST',
      body: { reason: reportReason.value, guestId: reportGuestId.value },
    })
    reportOpen.value = false
    toast.success(t('iftar.detail.reportSentToast'))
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

async function confirmBlockHost(): Promise<void> {
  if (!detail.value || detail.value.demo || submitting.value || !session.online) return
  submitting.value = true
  try {
    await apiRequest(`/users/${detail.value.hostId}/block`, { method: 'POST' })
    blockOpen.value = false
    toast.success(t('iftar.detail.blockedToast'))
    await router.replace('/together?section=iftar')
  } finally {
    submitting.value = false
  }
}
</script>

<template>
  <div class="space-y-4">
    <div v-if="loading" class="space-y-3">
      <Skeleton class="h-44 w-full rounded-[20px]" />
      <Skeleton class="h-28 w-full rounded-[20px]" />
    </div>

    <Card v-else-if="error || !detail" class="space-y-3">
      <p class="text-sm text-[var(--muted)]">{{ t('errors.not_found') }}</p>
      <Button size="sm" @click="fetchDetail">{{ t('ramadan.retry') }}</Button>
    </Card>

    <template v-else>
      <IftarCard :iftar="detail" :clickable="false" />

      <!-- Guest: Ask to join -->
      <Card
        v-if="
          !detail.isHost &&
          !detail.myRequest &&
          detail.status === 'open' &&
          (detail.joinAllowed || detail.joinDisabledReason === 'needs_seeker_kind')
        "
        class="space-y-3"
      >
        <Button block :disabled="!session.online" @click="openAskSheet">
          {{ t('iftar.detail.askToJoin') }}
        </Button>
      </Card>

      <!-- Guest: Accepted (place revealed!) -->
      <Card
        v-else-if="detail.myRequest?.status === 'accepted' && detail.lat !== undefined"
        class="space-y-3 border-[var(--accent)]/40 bg-[var(--accent)]/8"
      >
        <div class="flex items-center gap-2 text-[var(--accent)]">
          <IconCheckCircle class="h-5 w-5" />
          <h2 class="text-base font-bold">{{ t('iftar.detail.exactPlaceTitle') }}</h2>
        </div>

        <p
          v-if="detail.addressDetails"
          dir="auto"
          class="text-sm text-[var(--text)] [overflow-wrap:anywhere]"
        >
          {{ detail.addressDetails }}
        </p>
        <p dir="ltr" class="text-xs font-mono text-[var(--muted)]">
          {{ detail.lat.toFixed(5) }}, {{ detail.lon?.toFixed(5) }}
        </p>

        <div class="flex flex-wrap gap-2">
          <a
            :href="mapsUrl"
            target="_blank"
            rel="noopener noreferrer"
            class="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-[14px] bg-[var(--accent)] px-4 text-sm font-semibold text-white"
          >
            <IconMapPin class="h-4 w-4" />
            <span>{{ t('iftar.detail.openInMaps') }}</span>
            <IconArrowSquareOut class="h-4 w-4" />
          </a>

          <Button
            variant="secondary"
            :disabled="submitting || !session.online"
            @click="withdrawRequest"
          >
            {{ t('iftar.detail.cantCome') }}
          </Button>
        </div>
      </Card>

      <!-- Guest: Pending -->
      <Card v-else-if="detail.myRequest?.status === 'pending'" class="space-y-3">
        <div class="flex items-center gap-2 text-[var(--gold)]">
          <IconClock class="h-5 w-5" />
          <p class="text-sm font-semibold text-[var(--text)]">{{ t('iftar.pending') }}</p>
        </div>
        <p v-if="detail.demo" class="text-xs text-[var(--muted)]">
          {{ t('iftar.detail.demoAutoAcceptNote') }}
        </p>
        <Button
          variant="secondary"
          :disabled="submitting || !session.online"
          @click="withdrawRequest"
        >
          {{ t('iftar.detail.cantCome') }}
        </Button>
      </Card>

      <!-- Guest: Declined / Removed / Cancelled -->
      <Card v-else-if="detail.myRequest && detail.myRequest.status !== 'withdrawn'">
        <p class="text-sm text-[var(--muted)]">
          {{ t(`iftar.${detail.myRequest.status}`) }}
        </p>
      </Card>

      <!-- Host Management -->
      <template v-if="detail.isHost">
        <Card class="space-y-3">
          <div class="flex items-center justify-between gap-2">
            <h2 class="text-base font-bold">{{ t('iftar.detail.exactPlaceTitle') }}</h2>
            <span class="text-xs font-semibold tabular-nums text-[var(--muted)]">
              {{
                t('iftar.seatsMeter', {
                  taken: detail.seatsTaken,
                  total: detail.seats,
                })
              }}
            </span>
          </div>
          <Progress
            :value="detail.seatsTaken"
            :max="detail.seats"
            :label="t('iftar.seatsMeter', { taken: detail.seatsTaken, total: detail.seats })"
          />
          <p
            v-if="detail.addressDetails"
            dir="auto"
            class="text-sm text-[var(--text)] [overflow-wrap:anywhere]"
          >
            {{ detail.addressDetails }}
          </p>
          <p
            v-if="detail.lat !== undefined"
            dir="ltr"
            class="text-xs font-mono text-[var(--muted)]"
          >
            {{ detail.lat.toFixed(5) }}, {{ detail.lon?.toFixed(5) }}
          </p>
          <div v-if="detail.status === 'open'" class="pt-1">
            <Button
              size="sm"
              variant="soft-danger"
              :disabled="submitting || !session.online"
              @click="cancelOpen = true"
            >
              {{ t('iftar.detail.cancelIftar') }}
            </Button>
          </div>
        </Card>

        <Card class="space-y-3">
          <h2 class="text-base font-bold">{{ t('iftar.detail.requestsTitle') }}</h2>
          <p
            v-if="!detail.requests || detail.requests.length === 0"
            class="text-sm text-[var(--muted)]"
          >
            {{ t('iftar.detail.noRequests') }}
          </p>

          <div v-else class="divide-y divide-[var(--hairline)]">
            <div
              v-for="req in detail.requests"
              :key="req.id"
              class="space-y-2 py-3 first:pt-0 last:pb-0"
            >
              <div class="flex items-start justify-between gap-2">
                <div class="min-w-0">
                  <p
                    dir="auto"
                    class="text-sm font-bold text-[var(--text)] [overflow-wrap:anywhere]"
                  >
                    {{ req.guestName }}
                  </p>
                  <p class="text-xs text-[var(--muted)]">
                    {{ req.people }} ·
                    {{ t('iftar.detail.attendedCount', { count: req.attendedCount }) }}
                  </p>
                  <p v-if="req.note" class="mt-1 text-xs font-medium text-[var(--accent)]">
                    {{ t(`iftar.guestNotes.${req.note}`) }}
                  </p>
                </div>
                <Badge
                  :tone="
                    req.status === 'accepted'
                      ? 'accent'
                      : req.status === 'pending'
                        ? 'gold'
                        : 'neutral'
                  "
                >
                  {{ t(`iftar.${req.status}`) }}
                </Badge>
              </div>

              <div v-if="req.status === 'pending' && detail.status === 'open'" class="flex gap-2">
                <Button
                  size="sm"
                  :disabled="submitting || !session.online || req.people > detail.seatsLeft"
                  @click="hostAction(req.id, 'accept')"
                >
                  {{ t('iftar.detail.accept') }}
                </Button>
                <Button
                  size="sm"
                  variant="secondary"
                  :disabled="submitting || !session.online"
                  @click="hostAction(req.id, 'decline')"
                >
                  {{ t('iftar.detail.decline') }}
                </Button>
              </div>

              <div
                v-else-if="req.status === 'accepted' && detail.status === 'open'"
                class="flex gap-2"
              >
                <Button
                  size="sm"
                  variant="ghost"
                  class="text-[var(--danger)]"
                  :disabled="submitting || !session.online"
                  @click="hostAction(req.id, 'remove')"
                >
                  {{ t('iftar.detail.remove') }}
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  :disabled="submitting || !session.online"
                  @click="openReportDialog(req.guestId)"
                >
                  <IconFlag class="h-4 w-4" />
                  <span>{{ t('iftar.detail.reportAction') }}</span>
                </Button>
              </div>
            </div>
          </div>
        </Card>
      </template>

      <!-- Report / Block footer for non-host real iftars -->
      <div v-if="!detail.isHost && !detail.demo" class="flex justify-end gap-2 pt-1">
        <Button
          size="sm"
          variant="ghost"
          :disabled="!session.online"
          @click="openReportDialog(null)"
        >
          <IconFlag class="h-4 w-4" />
          <span>{{ t('iftar.detail.reportAction') }}</span>
        </Button>
        <Button
          size="sm"
          variant="ghost"
          class="text-[var(--danger)]"
          :disabled="!session.online"
          @click="blockOpen = true"
        >
          <IconProhibit class="h-4 w-4" />
          <span>{{ t('iftar.detail.blockHostAction') }}</span>
        </Button>
      </div>
    </template>

    <!-- Ask to join dialog -->
    <Dialog v-model:open="askOpen" :sheet="true" :title="t('iftar.detail.askToJoin')">
      <div class="mt-3 space-y-4">
        <div class="flex items-center justify-between gap-3">
          <span class="text-sm font-semibold">
            {{ t('iftar.detail.peopleLabel', { max: maxPeople }) }}
          </span>
          <div class="flex items-center gap-2">
            <Button
              size="sm"
              variant="secondary"
              :aria-label="t('iftar.detail.peopleLabel', { max: maxPeople })"
              :disabled="people <= 1"
              @click="people = Math.max(1, people - 1)"
            >
              <IconMinus class="h-4 w-4" />
            </Button>
            <span class="w-8 text-center text-base font-bold tabular-nums">{{ people }}</span>
            <Button
              size="sm"
              variant="secondary"
              :aria-label="t('iftar.detail.peopleLabel', { max: maxPeople })"
              :disabled="people >= maxPeople"
              @click="people = Math.min(maxPeople, people + 1)"
            >
              <IconPlus class="h-4 w-4" />
            </Button>
          </div>
        </div>

        <div class="space-y-2">
          <p class="text-sm font-semibold">{{ t('iftar.detail.noteLabel') }}</p>
          <div
            class="max-h-60 divide-y divide-[var(--hairline)] overflow-y-auto overscroll-contain rounded-[14px] border border-[var(--hairline)] bg-[var(--bg)]"
          >
            <button
              type="button"
              class="press-row flex min-h-[48px] w-full items-center justify-between gap-3 px-3.5 py-2.5 text-start text-sm transition-colors"
              :class="
                guestNote === null
                  ? 'bg-[var(--accent-soft)]/70 font-semibold text-[var(--accent)]'
                  : 'font-medium text-[var(--text)]'
              "
              @click="guestNote = null"
            >
              <span>{{ t('iftar.detail.noNote') }}</span>
              <IconCheck v-if="guestNote === null" class="h-4 w-4 shrink-0 text-[var(--accent)]" />
            </button>
            <button
              v-for="nid in IFTAR_GUEST_NOTES"
              :key="nid"
              type="button"
              class="press-row flex min-h-[48px] w-full items-center justify-between gap-3 px-3.5 py-2.5 text-start text-sm transition-colors"
              :class="
                guestNote === nid
                  ? 'bg-[var(--accent-soft)]/70 font-semibold text-[var(--accent)]'
                  : 'font-medium text-[var(--text)]'
              "
              @click="guestNote = nid"
            >
              <span>{{ t(`iftar.guestNotes.${nid}`) }}</span>
              <IconCheck v-if="guestNote === nid" class="h-4 w-4 shrink-0 text-[var(--accent)]" />
            </button>
          </div>
        </div>

        <Button block size="lg" :disabled="submitting || !session.online" @click="submitRequest">
          <span
            v-if="submitting"
            aria-hidden="true"
            class="h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent"
          />
          <span>{{ t('iftar.detail.sendRequest') }}</span>
        </Button>
      </div>
    </Dialog>

    <SafetyTipsModal v-model:open="safetyOpen" @acknowledged="onSafetyDone" />
    <SeekerKindModal v-model:open="seekerOpen" @selected="onSeekerDone" />

    <Dialog
      v-model:open="cancelOpen"
      :sheet="true"
      :title="t('iftar.detail.cancelIftar')"
      :description="t('iftar.detail.cancelConfirm')"
    >
      <div class="mt-4 flex flex-col gap-2 sm:flex-row sm:justify-end">
        <Button variant="secondary" @click="cancelOpen = false">{{ t('app.cancel') }}</Button>
        <Button variant="danger" :disabled="submitting" @click="cancelIftar">
          {{ t('iftar.detail.cancelIftar') }}
        </Button>
      </div>
    </Dialog>

    <Dialog v-model:open="reportOpen" :sheet="true" :title="t('iftar.detail.reportTitle')">
      <div class="mt-3 space-y-4">
        <div
          class="divide-y divide-[var(--hairline)] overflow-hidden rounded-[14px] border border-[var(--hairline)] bg-[var(--bg)]"
        >
          <button
            v-for="r in IFTAR_REPORT_REASONS"
            :key="r"
            type="button"
            class="press-row flex min-h-[48px] w-full items-center justify-between gap-3 px-3.5 py-2.5 text-start text-sm transition-colors"
            :class="
              reportReason === r
                ? 'bg-[var(--accent-soft)]/70 font-semibold text-[var(--accent)]'
                : 'font-medium text-[var(--text)]'
            "
            @click="reportReason = r"
          >
            <span>{{ t(`iftar.detail.reportReasons.${r}`) }}</span>
            <IconCheck v-if="reportReason === r" class="h-4 w-4 shrink-0 text-[var(--accent)]" />
          </button>
        </div>
        <div class="flex flex-col gap-2 sm:flex-row sm:justify-end">
          <Button variant="secondary" @click="reportOpen = false">{{ t('app.cancel') }}</Button>
          <Button variant="danger" :disabled="submitting" @click="submitReport">
            {{ t('iftar.detail.reportSubmit') }}
          </Button>
        </div>
      </div>
    </Dialog>

    <Dialog
      v-model:open="blockOpen"
      :sheet="true"
      :title="t('iftar.detail.blockConfirmTitle')"
      :description="t('iftar.detail.blockConfirmBody')"
    >
      <div class="mt-4 flex flex-col gap-2 sm:flex-row sm:justify-end">
        <Button variant="secondary" @click="blockOpen = false">{{ t('app.cancel') }}</Button>
        <Button variant="danger" :disabled="submitting" @click="confirmBlockHost">
          {{ t('iftar.detail.blockConfirmAction') }}
        </Button>
      </div>
    </Dialog>
  </div>
</template>
