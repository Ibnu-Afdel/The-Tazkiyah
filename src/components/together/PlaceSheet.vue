<script setup lang="ts">
// One place: photos, how to get there and reach it, hours, what is known about it, and a way to tell
// us what changed. Makan places send updates to Makan's reviewers; map places take votes here.
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { toast } from 'vue-sonner'
import IconArrowUpRight from '~icons/ph/arrow-up-right'
import IconCheck from '~icons/ph/check-circle-fill'
import IconSpinner from '~icons/ph/circle-notch-bold'
import IconGlobe from '~icons/ph/globe'
import IconNavigation from '~icons/ph/navigation-arrow'
import IconPhone from '~icons/ph/phone'
import IconTelegram from '~icons/ph/telegram-logo'
import IconWhatsapp from '~icons/ph/whatsapp-logo'
import { formatDistance } from '@shared/qibla'
import type {
  HalalAnswer,
  PlaceDetail,
  PlaceDetailKind,
  PlaceHours,
  PlaceReportIssue,
  PlaceReportRequest,
  PlaceRef,
  PlaceVoteRequest,
  PlaceVotes,
  MyPlaceVote,
} from '@shared/placeDetail'
import Badge from '@/components/ui/Badge.vue'
import Button from '@/components/ui/Button.vue'
import Dialog from '@/components/ui/Dialog.vue'
import Skeleton from '@/components/ui/Skeleton.vue'
import { apiRequest } from '@/lib/api'

const props = defineProps<{ place: PlaceRef | null }>()
const emit = defineEmits<{
  close: []
  /** Votes changed, so a list can update or hide the place. */
  voted: [osmId: string, votes: PlaceVotes]
}>()

const { t, locale } = useI18n()
const units = { m: (n: string) => t('units.m', { n }), km: (n: string) => t('units.km', { n }) }
const detail = ref<PlaceDetail | null>(null)
const failed = ref(false)
type Sending = 'update' | 'gone' | HalalAnswer
const sending = ref<Sending | null>(null)
const busy = computed(() => sending.value !== null)
/** Makan can take several seconds to accept an update; after a while, say so. */
const slow = ref(false)
const sent = ref(false)
const SLOW_AFTER_MS = 4000
const updateOpen = ref(false)
const issue = ref<PlaceReportIssue>('gone')
const rightName = ref('')
const details = ref('')
const halalSent = ref<HalalAnswer | null>(null)

const kind = computed<PlaceDetailKind>(() => detail.value?.kind ?? 'mosque')
const issues = computed<PlaceReportIssue[]>(() =>
  kind.value === 'food'
    ? ['name', 'photo', 'gone', 'closed', 'location', 'halal', 'other']
    : ['name', 'photo', 'gone', 'location', 'other'],
)
const mapsHref = computed(() =>
  detail.value
    ? `https://www.google.com/maps/search/?api=1&query=${detail.value.lat},${detail.value.lon}`
    : '#',
)

async function load(place: PlaceRef): Promise<void> {
  detail.value = null
  failed.value = false
  updateOpen.value = false
  halalSent.value = null
  sent.value = false
  try {
    const qs = new URLSearchParams({ source: place.source, id: place.id })
    detail.value = await apiRequest<PlaceDetail>(`/places/detail?${qs}`)
  } catch {
    failed.value = true
  }
}

watch(
  () => props.place,
  (place) => {
    if (place) void load(place)
  },
  { immediate: true },
)

const DAYS = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday']

function dayName(index: number): string {
  // 2024-01-01 was a Monday.
  return new Intl.DateTimeFormat(locale.value, { weekday: 'long' }).format(
    new Date(Date.UTC(2024, 0, 1 + index)),
  )
}

function hoursLines(hours: PlaceHours): string[] {
  if (hours.mode === 'text') return [hours.text]
  if (hours.mode === 'same-every-day') {
    return [t('place.everyDay', { open: hours.open, close: hours.close })]
  }
  return DAYS.flatMap((day, i) => {
    const h = hours.days[day]
    if (!h) return []
    return [`${dayName(i)}: ${h.closed ? t('place.closedDay') : `${h.open}–${h.close}`}`]
  })
}

async function answerHalal(answer: HalalAnswer): Promise<void> {
  const place = detail.value
  if (!place || busy.value) return
  sending.value = answer
  try {
    if (place.source === 'makan') {
      await apiRequest('/places/confirm', { method: 'POST', body: { placeId: place.id, answer } })
      halalSent.value = answer
      toast.success(t('nearby.reportSent'))
    } else {
      const next = place.myVote?.halal === answer ? null : answer
      await vote({ osmId: place.id, halal: next })
    }
  } catch {
    toast.error(t('nearby.reportFailed'))
  } finally {
    sending.value = null
  }
}

async function toggleGone(): Promise<void> {
  const place = detail.value
  if (!place || busy.value) return
  sending.value = 'gone'
  try {
    await vote({ osmId: place.id, gone: !place.myVote?.gone })
  } catch {
    toast.error(t('nearby.reportFailed'))
  } finally {
    sending.value = null
  }
}

async function vote(body: PlaceVoteRequest): Promise<void> {
  const res = await apiRequest<{ votes: PlaceVotes; myVote: MyPlaceVote }>('/places/vote', {
    method: 'POST',
    body,
  })
  if (detail.value) {
    detail.value = { ...detail.value, votes: res.votes, myVote: res.myVote }
  }
  emit('voted', body.osmId, res.votes)
}

async function sendUpdate(): Promise<void> {
  const place = detail.value
  if (!place || busy.value) return
  if (issue.value === 'name' && !rightName.value.trim()) return
  sending.value = 'update'
  const slowTimer = setTimeout(() => (slow.value = true), SLOW_AFTER_MS)
  try {
    const body: PlaceReportRequest = {
      placeId: place.id,
      issue: issue.value,
      name: issue.value === 'name' ? rightName.value.trim() : undefined,
      details: details.value.trim() || undefined,
    }
    await apiRequest('/places/report', { method: 'POST', body })
    updateOpen.value = false
    sent.value = true
    rightName.value = ''
    details.value = ''
  } catch {
    toast.error(t('nearby.reportFailed'))
  } finally {
    clearTimeout(slowTimer)
    slow.value = false
    sending.value = null
  }
}
</script>

<template>
  <Dialog
    sheet
    :open="place !== null"
    :title="place?.name ?? ''"
    @update:open="(v) => !v && emit('close')"
  >
    <div v-if="failed" class="space-y-3 py-4 text-center">
      <p class="text-sm text-[var(--muted)]">{{ t('place.failed') }}</p>
      <Button variant="secondary" @click="place && load(place)">{{ t('app.retry') }}</Button>
    </div>

    <div v-else-if="!detail" class="space-y-3">
      <Skeleton class="h-40 w-full rounded-[var(--radius-card)]" />
      <Skeleton class="h-5 w-2/3" />
      <Skeleton class="h-11 w-full rounded-[var(--radius-button)]" />
    </div>

    <div v-else class="space-y-5">
      <!-- Photos -->
      <div
        v-if="detail.photos.length > 0"
        class="-mx-1 flex snap-x snap-mandatory gap-2 overflow-x-auto px-1 pb-1"
      >
        <figure
          v-for="(photo, i) in detail.photos"
          :key="photo.url"
          class="relative shrink-0 snap-start overflow-hidden rounded-[var(--radius-card)] bg-[var(--surface-2)]"
          :class="detail.photos.length === 1 ? 'w-full' : 'w-[82%]'"
        >
          <img
            :src="photo.url"
            :alt="photo.alt ?? detail.name"
            :loading="i === 0 ? 'eager' : 'lazy'"
            class="aspect-[4/3] w-full object-cover"
          />
          <figcaption
            v-if="photo.credit"
            class="absolute end-2 bottom-2 rounded-full bg-black/55 px-2 py-0.5 text-[10px] text-white"
          >
            {{ t('place.photoCredit', { credit: photo.credit }) }}
          </figcaption>
        </figure>
      </div>

      <!-- Identity -->
      <div class="space-y-2">
        <p v-if="detail.nameLocal" dir="auto" class="text-sm text-[var(--muted)]">
          {{ detail.nameLocal }}
        </p>
        <p v-if="detail.address || detail.landmark" class="text-sm text-[var(--text)]">
          {{ [detail.address, detail.landmark].filter(Boolean).join(' · ') }}
          <span v-if="place?.distanceKm !== undefined" class="text-[var(--muted)] tabular-nums">
            · {{ formatDistance(place.distanceKm, units) }}
          </span>
        </p>
        <div class="flex flex-wrap gap-1.5">
          <Badge v-if="detail.halalLevel" tone="accent">
            {{ t(`nearby.halalLevel.${detail.halalLevel}`) }}
          </Badge>
          <Badge v-else-if="detail.kind === 'food'" tone="gold">{{ t('place.notChecked') }}</Badge>
          <Badge v-if="detail.verified" tone="accent">{{ t('nearby.verified') }}</Badge>
          <Badge v-if="detail.cuisine" tone="neutral">{{ detail.cuisine }}</Badge>
        </div>
        <p v-if="detail.halalNote" dir="auto" class="text-sm text-[var(--text)]">
          {{ detail.halalNote }}
        </p>
        <p v-if="detail.lastVerifiedAt" class="text-xs text-[var(--muted)]">
          {{
            t('place.lastChecked', {
              date: new Date(detail.lastVerifiedAt).toLocaleDateString(locale, {
                dateStyle: 'medium',
              }),
            })
          }}
        </p>
      </div>

      <!-- Actions -->
      <div class="grid grid-cols-2 gap-2">
        <a
          :href="mapsHref"
          target="_blank"
          rel="noopener noreferrer"
          class="press-row col-span-2 inline-flex min-h-[48px] items-center justify-center gap-2 rounded-[var(--radius-button)] bg-[var(--accent)] text-sm font-semibold text-[var(--accent-fg)]"
        >
          <IconNavigation class="h-4 w-4" />
          {{ t('place.directions') }}
        </a>
        <a
          v-if="detail.phone"
          :href="`tel:${detail.phone}`"
          class="press-row inline-flex min-h-[44px] items-center justify-center gap-2 rounded-[var(--radius-button)] border border-[var(--hairline)] text-sm font-semibold text-[var(--text)]"
        >
          <IconPhone class="h-4 w-4 text-[var(--accent)]" />
          {{ t('place.call') }}
        </a>
        <a
          v-if="detail.website"
          :href="detail.website"
          target="_blank"
          rel="noopener noreferrer"
          class="press-row inline-flex min-h-[44px] items-center justify-center gap-2 rounded-[var(--radius-button)] border border-[var(--hairline)] text-sm font-semibold text-[var(--text)]"
        >
          <IconGlobe class="h-4 w-4 text-[var(--accent)]" />
          {{ t('place.website') }}
        </a>
        <a
          v-if="detail.telegram"
          :href="`https://t.me/${detail.telegram}`"
          target="_blank"
          rel="noopener noreferrer"
          class="press-row inline-flex min-h-[44px] items-center justify-center gap-2 rounded-[var(--radius-button)] border border-[var(--hairline)] text-sm font-semibold text-[var(--text)]"
        >
          <IconTelegram class="h-4 w-4 text-[var(--accent)]" />
          {{ t('place.telegram') }}
        </a>
        <a
          v-if="detail.whatsapp"
          :href="`https://wa.me/${detail.whatsapp.replace(/\D/g, '')}`"
          target="_blank"
          rel="noopener noreferrer"
          class="press-row inline-flex min-h-[44px] items-center justify-center gap-2 rounded-[var(--radius-button)] border border-[var(--hairline)] text-sm font-semibold text-[var(--text)]"
        >
          <IconWhatsapp class="h-4 w-4 text-[var(--accent)]" />
          {{ t('place.whatsapp') }}
        </a>
      </div>

      <!-- Hours, facts, description -->
      <section v-if="detail.hours" class="space-y-1">
        <h3 class="text-xs font-semibold tracking-wide text-[var(--muted)] uppercase">
          {{ t('place.hours') }}
        </h3>
        <p
          v-for="line in hoursLines(detail.hours)"
          :key="line"
          dir="auto"
          class="text-sm text-[var(--text)] tabular-nums"
        >
          {{ line }}
        </p>
      </section>
      <div v-if="detail.facts.length > 0" class="flex flex-wrap gap-1.5">
        <Badge v-for="f in detail.facts" :key="f.code" :tone="f.yes ? 'accent' : 'neutral'">
          {{ t(`place.facts.${f.code}`) }}: {{ f.yes ? t('place.yes') : t('place.no') }}
        </Badge>
      </div>
      <p v-if="detail.description" dir="auto" class="text-sm leading-relaxed text-[var(--text)]">
        {{ detail.description }}
      </p>

      <!-- Halal answers (food) -->
      <section
        v-if="detail.kind === 'food'"
        class="space-y-2.5 rounded-[var(--radius-card)] border border-[var(--hairline)] p-3.5"
      >
        <h3 class="text-sm font-semibold text-[var(--text)]">{{ t('place.isItHalal') }}</h3>
        <p class="text-xs text-[var(--muted)]">
          {{ detail.source === 'osm' ? t('place.halalHintOsm') : t('place.halalHintMakan') }}
        </p>
        <div class="grid grid-cols-2 gap-2">
          <button
            v-for="answer in ['halal', 'not_halal'] as const"
            :key="answer"
            type="button"
            :disabled="busy || (detail.source === 'makan' && halalSent !== null)"
            :aria-pressed="detail.myVote?.halal === answer || halalSent === answer"
            class="press-row flex min-h-[48px] flex-col items-center justify-center rounded-[var(--radius-button)] border px-2 text-sm font-semibold transition-colors disabled:opacity-60"
            :class="
              detail.myVote?.halal === answer || halalSent === answer
                ? answer === 'halal'
                  ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
                  : 'border-[var(--danger)] bg-[var(--danger)]/10 text-[var(--danger)]'
                : 'border-[var(--hairline)] text-[var(--text)]'
            "
            @click="answerHalal(answer)"
          >
            <span class="inline-flex items-center gap-1.5">
              <IconSpinner
                v-if="sending === answer"
                class="h-4 w-4 animate-spin"
                aria-hidden="true"
              />
              {{ answer === 'halal' ? t('place.halal') : t('place.notHalal') }}
            </span>
            <span
              v-if="
                detail.votes &&
                (answer === 'halal' ? detail.votes.halal : detail.votes.notHalal) > 0
              "
              class="text-[11px] font-medium text-[var(--muted)] tabular-nums"
            >
              {{
                t('place.peopleSay', {
                  n: answer === 'halal' ? detail.votes.halal : detail.votes.notHalal,
                })
              }}
            </span>
          </button>
        </div>
      </section>

      <!-- Updates -->
      <section class="space-y-2.5">
        <template v-if="detail.source === 'osm'">
          <button
            type="button"
            :disabled="busy"
            :aria-pressed="detail.myVote?.gone ?? false"
            class="press-row flex min-h-[48px] w-full items-center justify-between gap-3 rounded-[var(--radius-button)] border px-3.5 text-sm"
            :class="
              detail.myVote?.gone
                ? 'border-[var(--danger)] bg-[var(--danger)]/10 font-semibold text-[var(--danger)]'
                : 'border-[var(--hairline)] text-[var(--text)]'
            "
            @click="toggleGone"
          >
            <span class="inline-flex items-center gap-1.5">
              <IconSpinner
                v-if="sending === 'gone'"
                class="h-4 w-4 animate-spin"
                aria-hidden="true"
              />
              {{ t('place.updateIssue.gone') }}
            </span>
            <span
              v-if="(detail.votes?.gone ?? 0) > 0"
              class="text-xs text-[var(--muted)] tabular-nums"
            >
              {{ t('place.peopleSay', { n: detail.votes?.gone ?? 0 }) }}
            </span>
          </button>
          <a
            v-if="detail.editUrl"
            :href="detail.editUrl"
            target="_blank"
            rel="noopener noreferrer"
            class="press-row flex min-h-[44px] items-center justify-between gap-2 rounded-[var(--radius-button)] px-1 text-sm font-semibold text-[var(--accent)]"
          >
            {{ t('place.fixOnOsm') }}
            <IconArrowUpRight class="h-4 w-4 shrink-0 rtl:-scale-x-100" />
          </a>
          <p class="text-[11px] text-[var(--muted)]">{{ t('nearby.sourceOsm') }}</p>
        </template>

        <template v-else>
          <div
            v-if="sent"
            role="status"
            class="sent-note flex min-h-[48px] items-center gap-2.5 rounded-[var(--radius-button)] bg-[var(--accent-soft)] px-3.5 text-sm font-semibold text-[var(--accent)]"
          >
            <IconCheck class="sent-check h-5 w-5 shrink-0" aria-hidden="true" />
            {{ t('nearby.reportSent') }}
          </div>
          <Button v-else-if="!updateOpen" block variant="secondary" @click="updateOpen = true">
            {{ t('place.sendUpdate') }}
          </Button>
          <div v-else class="space-y-2">
            <h3 class="text-sm font-semibold text-[var(--text)]">{{ t('place.sendUpdate') }}</h3>
            <label
              v-for="i in issues"
              :key="i"
              class="press-row flex min-h-[46px] cursor-pointer items-center gap-3 rounded-[var(--radius-button)] border px-3.5 text-sm"
              :class="
                issue === i
                  ? 'border-[var(--accent)] bg-[var(--accent-soft)] font-semibold text-[var(--text)]'
                  : 'border-[var(--hairline)] text-[var(--text)]'
              "
            >
              <input v-model="issue" type="radio" :value="i" class="accent-[var(--accent)]" />
              {{ t(`place.updateIssue.${i}`) }}
            </label>
            <input
              v-if="issue === 'name'"
              v-model="rightName"
              dir="auto"
              maxlength="120"
              :placeholder="t('place.rightName')"
              class="min-h-[46px] w-full rounded-[var(--radius-button)] border border-[var(--hairline)] bg-[var(--bg)] px-3 text-base text-[var(--text)] placeholder:text-[var(--muted)]"
            />
            <textarea
              v-model="details"
              dir="auto"
              rows="2"
              maxlength="500"
              :placeholder="t('nearby.reportDetails')"
              class="w-full resize-none rounded-[var(--radius-button)] border border-[var(--hairline)] bg-[var(--bg)] p-3 text-base text-[var(--text)] placeholder:text-[var(--muted)]"
            />
            <p class="text-xs text-[var(--muted)]" aria-live="polite">
              {{ slow ? t('place.stillSending') : t('place.reviewNote') }}
            </p>
            <div class="flex justify-end gap-2">
              <Button
                variant="secondary"
                :disabled="sending === 'update'"
                @click="updateOpen = false"
              >
                {{ t('app.cancel') }}
              </Button>
              <Button
                :disabled="busy || (issue === 'name' && !rightName.trim())"
                @click="sendUpdate"
              >
                <IconSpinner
                  v-if="sending === 'update'"
                  class="h-4 w-4 animate-spin"
                  aria-hidden="true"
                />
                {{ sending === 'update' ? t('place.sending') : t('nearby.reportSend') }}
              </Button>
            </div>
          </div>
          <p class="text-[11px] text-[var(--muted)]">{{ t('nearby.sourceMakan') }}</p>
        </template>
      </section>
    </div>
  </Dialog>
</template>

<style scoped>
/* The confirmation settles in once, after a send. */
.sent-note {
  animation: sent-in 280ms cubic-bezier(0.23, 1, 0.32, 1);
}
.sent-check {
  animation: sent-pop 360ms cubic-bezier(0.34, 1.56, 0.64, 1) 80ms both;
}
@keyframes sent-in {
  from {
    opacity: 0;
    transform: translateY(4px) scale(0.97);
  }
}
@keyframes sent-pop {
  from {
    opacity: 0;
    transform: scale(0.6);
  }
}
@media (prefers-reduced-motion: reduce) {
  .sent-note,
  .sent-check {
    animation: none;
  }
}
</style>
