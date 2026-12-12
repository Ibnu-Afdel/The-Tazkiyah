<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { toast } from 'vue-sonner'
import IconCheck from '~icons/ph/check-bold'
import IconLock from '~icons/ph/lock-simple'
import IconMedal from '~icons/ph/medal'
import { daysForBadge, type JourneysFile } from '@shared/journeys'
import Badge from '@/components/ui/Badge.vue'
import Button from '@/components/ui/Button.vue'
import Card from '@/components/ui/Card.vue'
import Progress from '@/components/ui/Progress.vue'
import Skeleton from '@/components/ui/Skeleton.vue'
import {
  journeyState,
  journeyText,
  loadJourneyState,
  loadJourneyTexts,
  setJourneyDay,
} from '@/lib/journeys'
import { useSessionStore } from '@/stores/session'

const { t } = useI18n()
const session = useSessionStore()
const texts = ref<JourneysFile | null>(null)
const loading = ref(true)
const failed = ref(false)
const busyDay = ref<number | null>(null)

const active = computed(() => journeyState.value?.active ?? null)
const text = computed(() => (active.value ? journeyText(texts.value, active.value.id) : null))
const badgeTarget = computed(() => (active.value ? daysForBadge(active.value.days) : 0))
const badgeEarned = computed(
  () => active.value !== null && active.value.doneDays.length >= badgeTarget.value,
)

async function load(): Promise<void> {
  loading.value = true
  failed.value = false
  try {
    const [file] = await Promise.all([
      loadJourneyTexts(session.user?.lang ?? 'en', session.contentVersion),
      loadJourneyState(),
    ])
    texts.value = file
  } catch {
    failed.value = true
  } finally {
    loading.value = false
  }
}

async function toggle(day: number): Promise<void> {
  if (!active.value || busyDay.value !== null || day > active.value.day) return
  busyDay.value = day
  try {
    await setJourneyDay(active.value.id, day, !active.value.doneDays.includes(day))
  } catch {
    toast.error(t('journey.saveFailed'))
  } finally {
    busyDay.value = null
  }
}

onMounted(load)
</script>

<template>
  <div class="space-y-4">
    <template v-if="loading">
      <Skeleton class="h-36 w-full rounded-[20px]" />
      <Skeleton class="h-80 w-full rounded-[20px]" />
    </template>

    <Card v-else-if="failed" class="space-y-3 text-center">
      <p class="text-sm text-[var(--muted)]">{{ t('journey.loadError') }}</p>
      <Button size="sm" variant="secondary" @click="load">{{ t('journey.retry') }}</Button>
    </Card>

    <Card v-else-if="!active || !text" class="text-center">
      <p class="text-sm text-[var(--muted)]">{{ t('journey.notRunning') }}</p>
    </Card>

    <template v-else>
      <Card class="lattice-bg space-y-3">
        <p class="text-[11px] font-semibold uppercase tracking-wide text-[var(--gold)]">
          {{ t('journey.label') }} ·
          {{ t('journey.dayOf', { day: active.day, days: active.days }) }}
        </p>
        <div>
          <h1 dir="auto" class="text-xl font-bold text-[var(--text)]">{{ text.title }}</h1>
          <p dir="auto" class="mt-1 text-sm text-[var(--muted)]">{{ text.description }}</p>
        </div>
        <Progress
          :value="active.doneDays.length"
          :max="active.days"
          :label="t('journey.progress', { done: active.doneDays.length, days: active.days })"
        />
        <div class="flex flex-wrap items-center justify-between gap-2 text-xs">
          <span class="font-semibold text-[var(--text)] tabular-nums">
            {{ t('journey.progress', { done: active.doneDays.length, days: active.days }) }}
          </span>
          <Badge :tone="badgeEarned ? 'gold' : 'neutral'">
            <IconMedal class="h-3.5 w-3.5" />
            <span>{{
              badgeEarned ? t('journey.badgeEarned') : t('journey.badgeGoal', { n: badgeTarget })
            }}</span>
            <span v-if="badgeEarned" dir="auto">· {{ text.badge }}</span>
          </Badge>
        </div>
      </Card>

      <Card padding="none" class="divide-y divide-[var(--hairline)] overflow-hidden">
        <div
          v-for="(action, i) in text.days"
          :key="i"
          class="flex items-center gap-3 px-4 py-3"
          :class="[
            i + 1 === active.day ? 'bg-[var(--accent-soft)]/50' : '',
            i + 1 > active.day ? 'opacity-55' : '',
          ]"
        >
          <span
            class="w-7 shrink-0 text-center text-xs font-bold tabular-nums"
            :class="i + 1 === active.day ? 'text-[var(--accent)]' : 'text-[var(--muted)]'"
            >{{ i + 1 }}</span
          >
          <div class="min-w-0 flex-1">
            <p
              v-if="i + 1 === active.day"
              class="text-[10px] font-bold uppercase tracking-wide text-[var(--accent)]"
            >
              {{ t('journey.today') }}
            </p>
            <p dir="auto" class="text-sm leading-snug text-[var(--text)]">{{ action }}</p>
          </div>
          <span
            v-if="i + 1 > active.day"
            class="inline-flex h-11 w-11 shrink-0 items-center justify-center text-[var(--muted)]"
            :aria-label="t('journey.locked')"
          >
            <IconLock class="h-4 w-4" />
          </span>
          <button
            v-else
            type="button"
            class="press-row inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full border transition-colors disabled:opacity-60"
            :class="
              active.doneDays.includes(i + 1)
                ? 'border-[var(--accent)] bg-[var(--accent)] text-white'
                : 'border-[var(--hairline)] text-[var(--muted)] hover:bg-[var(--surface-2)]'
            "
            :aria-pressed="active.doneDays.includes(i + 1)"
            :aria-label="t('journey.dayOf', { day: i + 1, days: active.days })"
            :disabled="busyDay !== null || !session.online"
            @click="toggle(i + 1)"
          >
            <IconCheck class="h-4 w-4" />
          </button>
        </div>
      </Card>

      <p class="px-1 text-center text-xs text-[var(--muted)]">{{ t('journey.noXp') }}</p>
    </template>
  </div>
</template>
