<script setup lang="ts">
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { toast } from 'vue-sonner'
import IconFlameFill from '~icons/ph/flame-fill'
import IconSnowflake from '~icons/ph/snowflake'
import { MAX_REST_DAYS_PER_MONTH } from '@shared/constants'
import type { RestDayResponse } from '@shared/types'
import Button from '@/components/ui/Button.vue'
import Card from '@/components/ui/Card.vue'
import Progress from '@/components/ui/Progress.vue'
import { apiRequest } from '@/lib/api'
import { useSessionStore } from '@/stores/session'

const { t } = useI18n()
const session = useSessionStore()
const takingRest = ref(false)

const restRemaining = computed(() => {
  const used = session.stats?.restUsed ?? 0
  return Math.max(0, MAX_REST_DAYS_PER_MONTH - used)
})

const canTakeRest = computed(() => {
  if (!session.online || !session.today) return false
  if (session.today.status === 'met' || session.today.status === 'rest') return false
  return restRemaining.value > 0
})

async function handleRestDay(): Promise<void> {
  if (takingRest.value) return
  takingRest.value = true
  try {
    const res = await apiRequest<RestDayResponse>('/streak/rest-day', {
      method: 'POST',
    })
    session.stats = res.streak
    if (session.today) {
      session.today = { ...session.today, status: 'rest' }
    }
    toast.success(t('today.restTakenToday'))
  } catch (err) {
    toast.error(err instanceof Error ? err.message : t('errors.generic'))
  } finally {
    takingRest.value = false
  }
}
</script>

<template>
  <Card class="space-y-3.5">
    <div class="flex items-center justify-between gap-2">
      <div class="flex items-center gap-2.5">
        <div
          class="flex h-9 w-9 shrink-0 items-center justify-center rounded-[12px] bg-[var(--flame)]/12 text-[var(--flame)]"
        >
          <IconFlameFill class="h-5 w-5" />
        </div>
        <h2 class="text-sm font-bold text-[var(--text)]">{{ t('today.streakCardTitle') }}</h2>
      </div>
      <span class="text-xs font-semibold text-[var(--muted)] tabular-nums">
        {{ t('today.streakBest', { count: session.stats?.streakBest ?? 0 }) }}
      </span>
    </div>

    <div class="grid grid-cols-2 gap-2">
      <div
        class="flex items-center gap-2.5 rounded-[14px] border border-[var(--flame)]/20 bg-[var(--flame)]/8 px-3 py-2.5"
      >
        <IconFlameFill class="h-4.5 w-4.5 shrink-0 text-[var(--flame)]" />
        <span class="min-w-0 truncate text-xs font-bold text-[var(--flame)] tabular-nums">
          {{ t('today.streak', session.stats?.streakCurrent ?? 0) }}
        </span>
      </div>
      <div
        class="flex items-center gap-2.5 rounded-[14px] border border-[var(--hairline)] bg-[var(--bg)] px-3 py-2.5"
      >
        <IconSnowflake class="h-4.5 w-4.5 shrink-0 text-[var(--muted)]" />
        <span class="min-w-0 truncate text-xs font-semibold text-[var(--text)] tabular-nums">
          {{ t('today.streakFreezes', session.stats?.freezes ?? 0) }}
        </span>
      </div>
    </div>

    <div
      v-if="session.stats?.repairOpen && session.stats.repairTarget"
      class="space-y-1.5 rounded-[14px] bg-[var(--sand)] p-3"
    >
      <p class="text-xs font-semibold text-[var(--text)] tabular-nums">
        {{
          t('today.repairOpen', {
            xp: session.today?.xp ?? 0,
            target: session.stats.repairTarget,
          })
        }}
      </p>
      <Progress
        :value="session.today?.xp ?? 0"
        :max="session.stats.repairTarget"
        :label="t('today.streakCardTitle')"
      />
    </div>

    <div
      class="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--hairline)] pt-3"
    >
      <span
        v-if="session.today?.status === 'rest'"
        class="text-xs font-semibold text-[var(--accent)]"
      >
        {{ t('today.restTakenToday') }}
      </span>
      <span v-else class="text-xs font-medium text-[var(--muted)] tabular-nums">
        {{ t('today.restRemaining', restRemaining) }}
      </span>

      <Button
        v-if="canTakeRest"
        variant="secondary"
        size="sm"
        :disabled="takingRest"
        @click="handleRestDay"
      >
        {{ t('today.takeRestDay') }}
      </Button>
    </div>
  </Card>
</template>
