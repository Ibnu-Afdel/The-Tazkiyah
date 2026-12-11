<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'
import IconFlameFill from '~icons/ph/flame-fill'
import IconGear from '~icons/ph/gear'
import IconMedal from '~icons/ph/medal'
import IconShareNetwork from '~icons/ph/share-network'
import IconTrophy from '~icons/ph/trophy'
import type { HeatmapDayItem, StatsHeatmapResponse } from '@shared/types'
import QadaCard from '@/components/ramadan/QadaCard.vue'
import Badge from '@/components/ui/Badge.vue'
import Button from '@/components/ui/Button.vue'
import Card from '@/components/ui/Card.vue'
import Dialog from '@/components/ui/Dialog.vue'
import ShareCardSheet from '@/components/ui/ShareCardSheet.vue'
import Skeleton from '@/components/ui/Skeleton.vue'
import { apiRequest } from '@/lib/api'
import type { ShareCardSpec } from '@/lib/shareCard'
import { useSessionStore } from '@/stores/session'

const { t } = useI18n()
const router = useRouter()
const session = useSessionStore()
const confirmDelete = ref(false)
const deleting = ref(false)
const shareOpen = ref(false)
const loadingStats = ref(true)
const statsData = ref<StatsHeatmapResponse | null>(null)

async function loadStats(): Promise<void> {
  if (!session.isAuthenticated || !session.online) {
    loadingStats.value = false
    return
  }
  loadingStats.value = true
  try {
    statsData.value = await apiRequest<StatsHeatmapResponse>('/stats/heatmap?weeks=13')
  } catch {
    statsData.value = null
  } finally {
    loadingStats.value = false
  }
}

function squareClass(day: HeatmapDayItem): string {
  if (day.status === 'met') return 'bg-[var(--accent)]'
  if (day.xp >= 15) return 'bg-[var(--accent)]/60'
  if (day.xp > 0) return 'bg-[var(--accent)]/30'
  if (day.status === 'rest' || day.status === 'frozen') return 'bg-[var(--gold)]/45'
  return 'bg-[var(--hairline)]/80'
}

const earnedCount = computed(() => statsData.value?.badges.filter((b) => b.earned).length ?? 0)
const avatarInitial = computed(() => {
  const name = session.user?.displayName?.trim()
  return name ? (Array.from(name)[0]?.toUpperCase() ?? 'T') : 'T'
})

const shareUrl = computed(() => (typeof window !== 'undefined' ? window.location.origin : ''))
const shareText = computed(() =>
  t('me.shareText', {
    level: session.stats?.level ?? 1,
    streak: session.stats?.streakCurrent ?? 0,
    xp: session.stats?.xpTotal ?? 0,
  }),
)
const shareDateLabel = computed(() => {
  const h = session.dates?.hijri
  if (!h) return ''
  return `${h.day} ${t(`hijriMonths.${h.monthKey}`)} ${h.year}`
})
const progressShareSpec = computed<ShareCardSpec | null>(() => {
  if (!shareOpen.value) return null
  return {
    kind: 'progress',
    lang: session.user?.lang ?? 'en',
    brand: t('welcome.title'),
    tagline: t('app.tagline'),
    dateLabel: shareDateLabel.value,
    displayName: session.user?.displayName ?? t('me.title'),
    badgeText: t('me.level', { level: session.stats?.level ?? 1 }),
    stats: [
      {
        label: t('share.streakStat'),
        value: t('share.daysValue', { count: session.stats?.streakCurrent ?? 0 }),
        tone: 'gold',
      },
      {
        label: t('share.xpStat'),
        value: String(session.stats?.xpTotal ?? 0),
        tone: 'accent',
      },
      {
        label: t('share.badgesStat'),
        value: `${earnedCount.value}/6`,
        tone: 'neutral',
      },
    ],
    heatmap: statsData.value?.days,
    heatmapCaption: t('share.activityCaption'),
    footerUrl: shareUrl.value,
  }
})

function shareProgress(): void {
  shareOpen.value = true
}

async function handleSignOut(): Promise<void> {
  await session.logout()
  await router.replace({ name: 'welcome' })
}

async function handleDelete(): Promise<void> {
  deleting.value = true
  try {
    await session.deleteAccount()
    confirmDelete.value = false
    await router.replace({ name: 'welcome' })
  } finally {
    deleting.value = false
  }
}

onMounted(() => {
  void loadStats()
})
</script>

<template>
  <div class="space-y-4">
    <div class="flex items-center justify-between gap-3">
      <h1 class="text-[22px] font-bold">{{ t('me.title') }}</h1>
      <div class="flex items-center gap-2">
        <button
          type="button"
          :aria-label="t('me.shareAction')"
          class="inline-flex h-11 w-11 items-center justify-center rounded-full border border-[var(--hairline)] bg-[var(--surface)] text-[var(--text)]"
          @click="shareProgress"
        >
          <IconShareNetwork class="h-5 w-5" />
        </button>
        <RouterLink
          to="/settings"
          :aria-label="t('me.settings')"
          class="inline-flex h-11 w-11 items-center justify-center rounded-full border border-[var(--hairline)] bg-[var(--surface)] text-[var(--text)]"
        >
          <IconGear class="h-5 w-5" />
        </RouterLink>
      </div>
    </div>

    <Card class="space-y-3.5">
      <div class="flex items-center gap-3">
        <div
          aria-hidden="true"
          class="flex h-12 w-12 shrink-0 items-center justify-center rounded-full border border-[var(--accent)]/25 bg-[var(--accent-soft)] text-lg font-bold text-[var(--accent)]"
        >
          {{ avatarInitial }}
        </div>
        <div class="min-w-0 flex-1">
          <div class="flex items-start justify-between gap-2">
            <p dir="auto" class="min-w-0 flex-1 text-lg font-bold [overflow-wrap:anywhere]">
              {{ session.user?.displayName }}
            </p>
            <Badge tone="gold" class="shrink-0 whitespace-nowrap">{{
              t('me.level', { level: session.stats?.level ?? 1 })
            }}</Badge>
          </div>
          <p class="text-xs font-medium text-[var(--muted)] tabular-nums">
            {{ t('me.xpTotal', { xp: session.stats?.xpTotal ?? 0 }) }}
          </p>
        </div>
      </div>

      <div class="flex flex-wrap gap-2">
        <Badge tone="flame">
          <IconFlameFill class="h-3.5 w-3.5" />
          <span>{{ t('today.streak', session.stats?.streakCurrent ?? 0) }}</span>
        </Badge>
        <Badge>{{ t('me.freezes', session.stats?.freezes ?? 0) }}</Badge>
        <Badge v-if="(session.stats?.trophies ?? 0) > 0" tone="gold">
          <IconTrophy class="h-3.5 w-3.5" />
          <span>{{ t('me.trophies', { count: session.stats?.trophies ?? 0 }) }}</span>
        </Badge>
      </div>
    </Card>

    <!-- 13-week activity calendar -->
    <Card class="space-y-3">
      <div class="flex items-center justify-between gap-2">
        <h2 class="text-sm font-bold text-[var(--text)]">{{ t('me.activityTitle') }}</h2>
        <span class="text-xs text-[var(--muted)]">{{ t('me.activityWeeks') }}</span>
      </div>

      <Skeleton v-if="loadingStats" class="h-[135px] w-full rounded-[12px]" />

      <div v-else-if="statsData" class="space-y-2.5">
        <div class="overflow-x-auto py-0.5">
          <div
            class="mx-auto grid w-fit grid-flow-col grid-rows-7 gap-1"
            dir="ltr"
            role="img"
            :aria-label="t('me.activityTitle')"
          >
            <div
              v-for="day in statsData.days"
              :key="day.localDate"
              :title="`${day.localDate}: ${day.xp} XP`"
              class="h-3 w-3 rounded-[3px] sm:h-3.5 sm:w-3.5"
              :class="squareClass(day)"
            />
          </div>
        </div>
        <div class="flex flex-wrap items-center justify-between gap-2">
          <p class="text-[11px] text-[var(--muted)]">{{ t('me.activityLegend') }}</p>
          <div aria-hidden="true" class="flex items-center gap-1">
            <span class="h-2.5 w-2.5 rounded-[2px] bg-[var(--hairline)]/80" />
            <span class="h-2.5 w-2.5 rounded-[2px] bg-[var(--accent)]/30" />
            <span class="h-2.5 w-2.5 rounded-[2px] bg-[var(--accent)]/60" />
            <span class="h-2.5 w-2.5 rounded-[2px] bg-[var(--accent)]" />
          </div>
        </div>
      </div>
    </Card>

    <!-- Badges -->
    <Card v-if="loadingStats" class="space-y-3">
      <div class="flex items-center justify-between gap-2">
        <Skeleton class="h-5 w-20 rounded-[6px]" />
        <Skeleton class="h-4 w-10 rounded-[6px]" />
      </div>
      <div class="grid grid-cols-2 gap-2">
        <Skeleton v-for="i in 6" :key="i" class="h-[38px] w-full rounded-[12px]" />
      </div>
    </Card>

    <Card v-else-if="statsData" class="space-y-3">
      <div class="flex items-center justify-between gap-2">
        <h2 class="text-sm font-bold text-[var(--text)]">{{ t('me.badgesTitle') }}</h2>
        <span dir="ltr" class="shrink-0 text-xs text-[var(--muted)] tabular-nums">
          {{ earnedCount }} / {{ statsData.badges.length }}
        </span>
      </div>
      <div class="grid grid-cols-2 gap-2">
        <div
          v-for="badge in statsData.badges"
          :key="badge.id"
          class="flex min-w-0 items-center gap-2 rounded-[12px] border px-2.5 py-2.5"
          :class="
            badge.earned
              ? 'border-[var(--accent)]/40 bg-[var(--accent-soft)]/70 text-[var(--text)]'
              : 'border-[var(--hairline)] bg-[var(--bg)] text-[var(--muted)] opacity-60'
          "
        >
          <IconMedal
            class="h-4 w-4 shrink-0"
            :class="badge.earned ? 'text-[var(--gold)]' : 'text-[var(--muted)]'"
          />
          <span class="min-w-0 truncate text-xs font-semibold">{{
            t(`me.badges.${badge.id}`)
          }}</span>
        </div>
      </div>
    </Card>

    <QadaCard />

    <div class="space-y-2">
      <Button variant="secondary" block @click="handleSignOut">
        {{ t('me.signOut') }}
      </Button>
      <Button variant="soft-danger" block @click="confirmDelete = true">
        {{ t('me.deleteAccount') }}
      </Button>
    </div>

    <Dialog
      v-model:open="confirmDelete"
      sheet
      :title="t('me.deleteConfirmTitle')"
      :description="t('me.deleteConfirmBody')"
    >
      <div class="mt-4 flex flex-col gap-2 sm:flex-row sm:justify-end">
        <Button variant="secondary" @click="confirmDelete = false">
          {{ t('app.cancel') }}
        </Button>
        <Button variant="danger" :disabled="deleting" @click="handleDelete">
          <span
            v-if="deleting"
            aria-hidden="true"
            class="h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent"
          />
          <span>{{ t('me.deleteConfirmAction') }}</span>
        </Button>
      </div>
    </Dialog>

    <ShareCardSheet
      v-model:open="shareOpen"
      :spec="progressShareSpec"
      :share-title="t('welcome.title')"
      :share-text="shareText"
      :share-url="shareUrl"
      file-name="tazkiyah-progress.png"
    />
  </div>
</template>
