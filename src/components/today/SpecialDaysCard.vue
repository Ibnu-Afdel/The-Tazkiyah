<script setup lang="ts">
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import IconCalendarBlank from '~icons/ph/calendar-blank'
import { getUpcomingSpecialDays } from '@shared/specialDays'
import Card from '@/components/ui/Card.vue'
import { useSessionStore } from '@/stores/session'

const { t } = useI18n()
const session = useSessionStore()
const expanded = ref(false)

const allDays = computed(() => {
  const h = session.dates?.hijri
  if (!h) return []
  return getUpcomingSpecialDays(h.year, h.month, h.day)
})

const visibleDays = computed(() => (expanded.value ? allDays.value : allDays.value.slice(0, 2)))
const hiddenCount = computed(() => Math.max(0, allDays.value.length - 2))
</script>

<template>
  <Card v-if="allDays.length > 0" class="space-y-3">
    <div class="flex items-center justify-between gap-2">
      <div class="flex items-center gap-2.5">
        <div
          class="flex h-9 w-9 shrink-0 items-center justify-center rounded-[12px] bg-[var(--accent-soft)] text-[var(--accent)]"
        >
          <IconCalendarBlank class="h-4.5 w-4.5" />
        </div>
        <h2 class="text-sm font-bold text-[var(--text)]">{{ t('today.upcomingTitle') }}</h2>
      </div>
      <button
        v-if="hiddenCount > 0"
        type="button"
        class="inline-flex min-h-[44px] items-center rounded-full px-2 text-xs font-semibold text-[var(--accent)] hover:bg-[var(--accent-soft)]"
        @click="expanded = !expanded"
      >
        {{ expanded ? t('today.showFewerDays') : t('today.showMoreDays', { count: hiddenCount }) }}
      </button>
    </div>

    <div class="divide-y divide-[var(--hairline)] border-t border-[var(--hairline)] pt-1">
      <div
        v-for="item in visibleDays"
        :key="item.key"
        class="flex items-center justify-between gap-3 py-2.5 last:pb-0"
      >
        <span class="min-w-0 text-sm font-medium text-[var(--text)]">
          {{ t(`today.specialDays.${item.key}`) }}
        </span>
        <span
          class="shrink-0 rounded-full bg-[var(--surface-2)] px-2.5 py-0.5 text-xs font-semibold text-[var(--muted)] tabular-nums"
        >
          {{ item.hijriDay }} {{ t(`hijriMonths.${item.monthKey}`) }}
        </span>
      </div>
    </div>
  </Card>
</template>
