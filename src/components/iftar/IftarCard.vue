<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import IconBuildings from '~icons/ph/buildings'
import IconClock from '~icons/ph/clock'
import IconForkKnife from '~icons/ph/fork-knife'
import IconHouse from '~icons/ph/house'
import IconMapPin from '~icons/ph/map-pin'
import IconUsers from '~icons/ph/users'
import type { IftarPublicSummary } from '@shared/types'
import Badge from '@/components/ui/Badge.vue'
import Card from '@/components/ui/Card.vue'

interface Props {
  iftar: IftarPublicSummary
  clickable?: boolean
}

const props = withDefaults(defineProps<Props>(), {
  clickable: true,
})
const emit = defineEmits<{ select: [iftar: IftarPublicSummary] }>()
const { t } = useI18n()

const placeIcon = computed(() => {
  switch (props.iftar.placeKind) {
    case 'home':
      return IconHouse
    case 'mosque':
      return IconBuildings
    case 'restaurant':
      return IconForkKnife
    default:
      return IconMapPin
  }
})

const isUnavailable = computed(
  () =>
    props.iftar.status !== 'open' ||
    props.iftar.seatsLeft <= 0 ||
    props.iftar.joinAllowed === false,
)

const statusBadge = computed<{
  label: string
  tone: 'accent' | 'gold' | 'flame' | 'neutral'
} | null>(() => {
  if (props.iftar.status === 'cancelled') {
    return { label: t('iftar.cancelled'), tone: 'flame' }
  }
  const req = props.iftar.myRequest
  if (req) {
    if (req.status === 'accepted') return { label: t('iftar.accepted'), tone: 'accent' }
    if (req.status === 'pending') return { label: t('iftar.pending'), tone: 'gold' }
    if (req.status === 'declined') return { label: t('iftar.declined'), tone: 'neutral' }
    if (req.status === 'removed') return { label: t('iftar.removed'), tone: 'neutral' }
    if (req.status === 'cancelled') return { label: t('iftar.cancelled'), tone: 'flame' }
  }
  if (props.iftar.seatsLeft <= 0) {
    return { label: t('iftar.full'), tone: 'neutral' }
  }
  return null
})
</script>

<template>
  <component
    :is="props.clickable ? 'button' : 'div'"
    :type="props.clickable ? 'button' : undefined"
    class="block w-full text-start"
    @click="props.clickable ? emit('select', props.iftar) : undefined"
  >
    <Card
      :class="
        [
          'space-y-3 transition-opacity',
          isUnavailable && !props.iftar.myRequest ? 'opacity-70' : '',
          props.clickable ? 'hover:border-[var(--accent)]/40' : '',
        ]
          .filter(Boolean)
          .join(' ')
      "
    >
      <div class="flex items-start justify-between gap-2">
        <div class="flex min-w-0 items-center gap-2.5">
          <span
            class="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-[12px] bg-[var(--accent)]/12 text-[var(--accent)]"
          >
            <component :is="placeIcon" class="h-5 w-5" />
          </span>
          <div class="min-w-0 flex-1">
            <div class="flex flex-wrap items-center gap-1.5">
              <h3
                dir="auto"
                :title="props.iftar.areaName"
                class="line-clamp-2 text-base font-bold text-[var(--text)] [overflow-wrap:anywhere]"
              >
                {{ props.iftar.areaName }}
              </h3>
              <Badge v-if="props.iftar.demo" tone="gold">{{ t('iftar.demo') }}</Badge>
            </div>
            <p class="mt-0.5 truncate text-xs text-[var(--muted)]">
              <span dir="auto">{{ t('iftar.hostLabel', { name: props.iftar.hostName }) }}</span> ·
              {{ t(`iftar.placeKinds.${props.iftar.placeKind}`) }}
            </p>
          </div>
        </div>

        <Badge v-if="props.iftar.distanceKm !== undefined" tone="neutral" class="shrink-0">
          {{ t('iftar.distanceKm', { km: props.iftar.distanceKm }) }}
        </Badge>
      </div>

      <div
        class="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[var(--muted)] tabular-nums"
      >
        <span class="inline-flex items-center gap-1 whitespace-nowrap">
          <IconClock class="h-3.5 w-3.5" />
          <span>{{
            t('iftar.dateRamadan', { day: props.iftar.hijriDay, date: props.iftar.date })
          }}</span>
        </span>
        <span class="whitespace-nowrap">{{
          t('iftar.iftarAt', { time: props.iftar.iftarTime })
        }}</span>
        <span class="whitespace-nowrap">{{
          t('iftar.meetAt', { time: props.iftar.meetTime })
        }}</span>
      </div>

      <div class="flex flex-wrap items-center gap-2">
        <Badge tone="neutral">
          <IconUsers class="h-3.5 w-3.5" />
          <span>{{ t(`iftar.audiences.${props.iftar.audience}`) }}</span>
        </Badge>
        <Badge :tone="props.iftar.seatsLeft > 0 ? 'accent' : 'neutral'">
          {{ t('iftar.seatsLeft', props.iftar.seatsLeft) }}
        </Badge>
        <Badge v-if="statusBadge" :tone="statusBadge.tone">
          {{ statusBadge.label }}
        </Badge>
      </div>

      <div v-if="props.iftar.notes.length > 0" class="flex flex-wrap gap-1.5">
        <span
          v-for="noteId in props.iftar.notes"
          :key="noteId"
          class="rounded-full border border-[var(--hairline)] bg-[var(--bg)] px-2.5 py-0.5 text-[11px] font-medium text-[var(--muted)]"
        >
          {{ t(`iftar.hostNotes.${noteId}`) }}
        </span>
      </div>

      <p
        v-if="props.iftar.joinDisabledReason && !props.iftar.myRequest && props.iftar.seatsLeft > 0"
        class="text-xs font-medium text-[var(--muted)]"
      >
        {{ t(`iftar.reasons.${props.iftar.joinDisabledReason}`) }}
      </p>
    </Card>
  </component>
</template>
