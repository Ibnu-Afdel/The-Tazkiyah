<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'
import { toast } from 'vue-sonner'
import IconCaretRight from '~icons/ph/caret-right'
import IconCheck from '~icons/ph/check-bold'
import IconPath from '~icons/ph/path'
import type { JourneysFile } from '@shared/journeys'
import Card from '@/components/ui/Card.vue'
import Progress from '@/components/ui/Progress.vue'
import {
  journeyState,
  journeyText,
  loadJourneyState,
  loadJourneyTexts,
  setJourneyDay,
} from '@/lib/journeys'
import { useSessionStore } from '@/stores/session'

const { t } = useI18n()
const router = useRouter()
const session = useSessionStore()
const texts = ref<JourneysFile | null>(null)
const busy = ref(false)

const active = computed(() => journeyState.value?.active ?? null)
const upcoming = computed(() => journeyState.value?.upcoming ?? null)
const text = computed(() => {
  const id = active.value?.id ?? upcoming.value?.id
  return id ? journeyText(texts.value, id) : null
})
const todayDone = computed(() =>
  active.value ? active.value.doneDays.includes(active.value.day) : false,
)
const todayAction = computed(() =>
  active.value && text.value ? (text.value.days[active.value.day - 1] ?? '') : '',
)

async function load(): Promise<void> {
  try {
    const [file] = await Promise.all([
      loadJourneyTexts(session.user?.lang ?? 'en', session.contentVersion),
      loadJourneyState(),
    ])
    texts.value = file
  } catch {
    texts.value = null
  }
}

async function toggleToday(): Promise<void> {
  if (!active.value || busy.value) return
  busy.value = true
  try {
    await setJourneyDay(active.value.id, active.value.day, !todayDone.value)
    if ('vibrate' in navigator) navigator.vibrate(12)
  } catch {
    toast.error(t('journey.saveFailed'))
  } finally {
    busy.value = false
  }
}

onMounted(load)
watch(
  () => [session.dates?.hijri.day, session.dates?.hijri.month, session.user?.lang],
  () => void load(),
)
</script>

<template>
  <Card v-if="active && text" class="space-y-3">
    <button
      type="button"
      class="flex w-full items-start justify-between gap-3 text-start"
      @click="router.push('/journey')"
    >
      <div class="flex min-w-0 items-center gap-3">
        <span
          class="flex h-10 w-10 shrink-0 items-center justify-center rounded-[12px] bg-[var(--gold)]/15 text-[var(--gold)]"
        >
          <IconPath class="h-5 w-5" />
        </span>
        <div class="min-w-0">
          <p class="text-[11px] font-semibold uppercase tracking-wide text-[var(--gold)]">
            {{ t('journey.label') }} ·
            {{ t('journey.dayOf', { day: active.day, days: active.days }) }}
          </p>
          <p dir="auto" class="truncate text-sm font-bold text-[var(--text)]">{{ text.title }}</p>
        </div>
      </div>
      <IconCaretRight class="mt-3 h-4 w-4 shrink-0 text-[var(--muted)] rtl:rotate-180" />
    </button>

    <p dir="auto" class="text-[15px] leading-relaxed font-medium text-[var(--text)]">
      {{ todayAction }}
    </p>

    <div class="flex items-center gap-3">
      <Progress
        class="flex-1"
        :value="active.doneDays.length"
        :max="active.days"
        :label="t('journey.progress', { done: active.doneDays.length, days: active.days })"
      />
      <span class="shrink-0 text-xs font-semibold text-[var(--muted)] tabular-nums"
        >{{ active.doneDays.length }}/{{ active.days }}</span
      >
    </div>

    <button
      type="button"
      class="press-row inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-full text-sm font-semibold transition-colors disabled:opacity-70"
      :class="
        todayDone
          ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
          : 'bg-[var(--accent)] text-white hover:opacity-95'
      "
      :aria-pressed="todayDone"
      :disabled="busy || !session.online"
      @click="toggleToday"
    >
      <IconCheck class="h-4 w-4" />
      <span>{{ todayDone ? t('journey.doneToday') : t('journey.markToday') }}</span>
    </button>
  </Card>

  <Card v-else-if="upcoming && text" class="flex items-center gap-3">
    <span
      class="flex h-10 w-10 shrink-0 items-center justify-center rounded-[12px] bg-[var(--gold)]/15 text-[var(--gold)]"
    >
      <IconPath class="h-5 w-5" />
    </span>
    <div class="min-w-0">
      <p class="text-[11px] font-semibold uppercase tracking-wide text-[var(--gold)]">
        {{ t('journey.startsIn', { n: upcoming.startsInDays }) }}
      </p>
      <p dir="auto" class="text-sm font-bold text-[var(--text)]">{{ text.title }}</p>
      <p dir="auto" class="text-xs text-[var(--muted)]">{{ text.description }}</p>
    </div>
  </Card>
</template>
