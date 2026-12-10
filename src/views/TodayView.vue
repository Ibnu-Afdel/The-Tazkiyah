<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import IconFlameFill from '~icons/ph/flame-fill'
import InstallCard from '@/components/InstallCard.vue'
import PrayerStrip from '@/components/prayer/PrayerStrip.vue'
import Badge from '@/components/ui/Badge.vue'
import Card from '@/components/ui/Card.vue'
import Progress from '@/components/ui/Progress.vue'
import { useSessionStore } from '@/stores/session'

const { t } = useI18n()
const session = useSessionStore()

const hijriLine = computed(() => {
  const h = session.dates?.hijri
  if (!h) return ''
  return `${h.day} ${t(`hijriMonths.${h.monthKey}`)} ${h.year}`
})

const ethiopianLine = computed(() => {
  const e = session.dates?.ethiopian
  if (!e || (!session.settings?.showEthiopian && session.user?.lang !== 'am')) return ''
  return `${e.day} ${t(`ethiopianMonths.${e.monthKey}`)} ${e.year}`
})

const gregorianLine = computed(() => session.dates?.localDate ?? '')
</script>

<template>
  <div class="space-y-4">
    <header class="flex items-start justify-between gap-3">
      <div class="min-w-0">
        <h1 class="text-[22px] font-bold tracking-tight">
          {{ t('today.greeting', { name: session.user?.displayName ?? '' }) }}
        </h1>
        <p class="mt-0.5 text-sm text-[var(--muted)] tabular-nums">
          <span>{{ hijriLine }}</span>
          <span v-if="gregorianLine"> · {{ gregorianLine }}</span>
          <span v-if="ethiopianLine"> · {{ ethiopianLine }}</span>
        </p>
      </div>
      <Badge tone="flame" class="shrink-0">
        <IconFlameFill class="h-3.5 w-3.5" />
        <span>{{ session.stats?.streakCurrent ?? 0 }}</span>
      </Badge>
    </header>

    <Card class="lattice-bg space-y-3">
      <div class="flex items-center justify-between gap-2">
        <span class="text-sm font-semibold">
          {{
            t('today.dailyGoal', {
              xp: session.today?.xp ?? 0,
              goal: session.today?.goal ?? 30,
            })
          }}
        </span>
        <Badge tone="gold">
          {{ t('me.level', { level: session.stats?.level ?? 1 }) }}
        </Badge>
      </div>
      <Progress
        :value="session.today?.xp ?? 0"
        :max="session.today?.goal ?? 30"
        :label="
          t('today.dailyGoal', {
            xp: session.today?.xp ?? 0,
            goal: session.today?.goal ?? 30,
          })
        "
      />
      <p class="text-xs text-[var(--muted)]">
        {{ t('today.hijriNote') }}
      </p>
    </Card>

    <PrayerStrip />

    <InstallCard />

    <Card>
      <p class="text-sm text-[var(--muted)]">{{ t('today.placeholder') }}</p>
    </Card>
  </div>
</template>
