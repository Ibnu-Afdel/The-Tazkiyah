<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { toast } from 'vue-sonner'
import IconArrowDown from '~icons/ph/arrow-down'
import IconArrowUp from '~icons/ph/arrow-up'
import IconTrophy from '~icons/ph/trophy'
import type { ClaimSeasonsResponse, LeaderboardTotalResponse, LeagueResponse } from '@shared/types'
import LeagueEmblem from '@/components/together/LeagueEmblem.vue'
import Badge from '@/components/ui/Badge.vue'
import Button from '@/components/ui/Button.vue'
import Card from '@/components/ui/Card.vue'
import SegmentedTabs from '@/components/ui/SegmentedTabs.vue'
import Skeleton from '@/components/ui/Skeleton.vue'
import { apiRequest } from '@/lib/api'
import { useSessionStore } from '@/stores/session'

const { t } = useI18n()
const session = useSessionStore()

const boardTab = ref<'league' | 'total'>('league')
const loadingLeague = ref(true)
const league = ref<LeagueResponse | null>(null)
const claiming = ref(false)

const loadingTotal = ref(false)
const totalBoard = ref<LeaderboardTotalResponse | null>(null)

async function fetchLeague(): Promise<void> {
  if (!session.isAuthenticated) return
  loadingLeague.value = true
  try {
    league.value = await apiRequest<LeagueResponse>('/league')
  } catch {
    league.value = null
  } finally {
    loadingLeague.value = false
  }
}

async function fetchTotal(): Promise<void> {
  if (!session.isAuthenticated) return
  loadingTotal.value = true
  try {
    totalBoard.value = await apiRequest<LeaderboardTotalResponse>('/leaderboard/total')
  } catch {
    totalBoard.value = null
  } finally {
    loadingTotal.value = false
  }
}

async function switchBoard(next: 'league' | 'total'): Promise<void> {
  boardTab.value = next
  if (next === 'total' && !totalBoard.value) {
    await fetchTotal()
  }
}

async function claimRewards(): Promise<void> {
  if (claiming.value) return
  claiming.value = true
  try {
    const res = await apiRequest<ClaimSeasonsResponse>('/seasons/claim', { method: 'POST' })
    if (res.claimedCount > 0) {
      toast.success(
        t('leagues.claimedToast', {
          trophies: res.trophiesAdded,
          freezes: res.freezesAdded,
        }),
      )
      await Promise.all([fetchLeague(), session.refreshSession()])
    }
  } catch {
    toast.error(t('leagues.loadError'))
  } finally {
    claiming.value = false
  }
}

onMounted(() => {
  void fetchLeague()
})
</script>

<template>
  <div class="space-y-4">
    <!-- Sub-tabs: My league | All-time -->
    <SegmentedTabs
      :model-value="boardTab"
      :options="[
        { value: 'league', label: t('leagues.myLeagueTab') },
        { value: 'total', label: t('leagues.allTimeTab') },
      ]"
      @update:model-value="(val) => switchBoard(val as 'league' | 'total')"
    />

    <!-- MY LEAGUE -->
    <template v-if="boardTab === 'league'">
      <div v-if="loadingLeague" class="space-y-3">
        <Skeleton class="h-24 w-full rounded-[20px]" />
        <Skeleton class="h-56 w-full rounded-[20px]" />
      </div>

      <Card v-else-if="!league" class="py-6 text-center">
        <p class="text-sm text-[var(--muted)]">{{ t('leagues.loadError') }}</p>
      </Card>

      <template v-else>
        <!-- Pending season rewards banner -->
        <Card
          v-if="league.pendingReward"
          class="taz-pop space-y-3 border-[var(--gold)]/50 bg-[var(--gold)]/10"
        >
          <div class="flex items-start justify-between gap-3">
            <div class="flex items-center gap-2.5">
              <IconTrophy class="h-5 w-5 shrink-0 text-[var(--gold)]" />
              <div>
                <p class="text-sm font-bold text-[var(--text)]">
                  {{ t('leagues.rewardBannerTitle', { season: league.pendingReward.seasonId }) }}
                </p>
                <p class="text-xs text-[var(--muted)]">
                  {{
                    t('leagues.rewardSummary', {
                      trophies: league.pendingReward.trophies,
                      freezes: league.pendingReward.freezes,
                    })
                  }}
                </p>
              </div>
            </div>
            <Button size="sm" :disabled="claiming" @click="claimRewards">
              <span
                v-if="claiming"
                aria-hidden="true"
                class="h-3.5 w-3.5 animate-spin rounded-full border-2 border-current border-t-transparent"
              />
              <span>{{ t('leagues.claimAction') }}</span>
            </Button>
          </div>
        </Card>

        <!-- Tier header card -->
        <Card class="flex items-center justify-between gap-3">
          <div class="flex items-center gap-3">
            <LeagueEmblem :tier-key="league.tierKey" :size="44" class="text-[var(--accent)]" />
            <div>
              <p class="text-base font-bold text-[var(--text)]">
                {{ t(`leagues.tiers.${league.tierKey}`) }}
              </p>
              <p class="text-xs text-[var(--muted)]">
                {{
                  league.season.daysLeft !== null
                    ? t('leagues.daysLeft', league.season.daysLeft)
                    : league.season.id
                }}
              </p>
            </div>
          </div>
          <div class="text-end">
            <p class="text-xs text-[var(--muted)]">{{ t('leagues.yourXp') }}</p>
            <p class="text-base font-bold tabular-nums text-[var(--text)]">
              {{ t('learn.xpValue', { n: league.myXp }) }}
            </p>
          </div>
        </Card>

        <!-- Join prompt when 0 league XP in current season -->
        <Card v-if="league.rows.length === 0" class="py-6 text-center space-y-2">
          <p class="text-sm font-semibold text-[var(--text)]">{{ t('leagues.joinPromptTitle') }}</p>
          <p class="text-xs text-[var(--muted)]">{{ t('leagues.joinPromptBody') }}</p>
        </Card>

        <!-- Cohort rows -->
        <Card v-else class="divide-y divide-[var(--hairline)] p-0 overflow-hidden">
          <div
            v-for="row in league.rows"
            :key="row.userId"
            class="flex items-center justify-between gap-3 px-4 py-3"
            :class="row.isMe ? 'bg-[var(--accent)]/10' : ''"
          >
            <div class="flex min-w-0 items-center gap-3">
              <span
                class="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-bold tabular-nums"
                :class="
                  row.rank === 1
                    ? 'bg-[var(--gold)]/25 text-[var(--gold-fg)] dark:text-[var(--gold)]'
                    : row.zone === 'promote'
                      ? 'bg-[var(--accent)]/15 text-[var(--accent)]'
                      : row.zone === 'demote'
                        ? 'bg-[var(--danger)]/15 text-[var(--danger)]'
                        : 'bg-[var(--bg)] text-[var(--muted)]'
                "
              >
                {{ row.rank }}
              </span>
              <div class="min-w-0 flex-1">
                <p class="flex min-w-0 items-center gap-1 text-sm font-semibold text-[var(--text)]">
                  <span dir="auto" class="min-w-0 truncate">{{ row.name }}</span>
                  <span v-if="row.isMe" class="shrink-0 text-xs font-bold text-[var(--accent)]">
                    {{ t('leagues.youTag') }}
                  </span>
                </p>
              </div>
            </div>

            <div class="flex shrink-0 items-center gap-2">
              <IconArrowUp
                v-if="row.zone === 'promote'"
                class="h-3.5 w-3.5 text-[var(--accent)]"
                :aria-label="t('leagues.promoteZone')"
              />
              <IconArrowDown
                v-else-if="row.zone === 'demote'"
                class="h-3.5 w-3.5 text-[var(--danger)]"
                :aria-label="t('leagues.demoteZone')"
              />
              <span class="text-sm font-bold tabular-nums text-[var(--text)]">
                {{ t('learn.xpValue', { n: row.xp }) }}
              </span>
            </div>
          </div>
        </Card>
      </template>
    </template>

    <!-- ALL-TIME TOP 50 -->
    <template v-else>
      <div v-if="loadingTotal" class="space-y-3">
        <Skeleton class="h-16 w-full rounded-[20px]" />
        <Skeleton class="h-56 w-full rounded-[20px]" />
      </div>

      <Card v-else-if="!totalBoard" class="py-6 text-center">
        <p class="text-sm text-[var(--muted)]">{{ t('leagues.loadError') }}</p>
      </Card>

      <template v-else>
        <Card class="flex items-center justify-between gap-3">
          <div>
            <p class="text-xs text-[var(--muted)]">{{ t('leagues.myAllTimeRank') }}</p>
            <p class="text-base font-bold text-[var(--text)] tabular-nums">
              {{ totalBoard.myRank }}
            </p>
          </div>
          <Badge tone="neutral">{{ t('learn.xpValue', { n: totalBoard.myXpTotal }) }}</Badge>
        </Card>

        <Card class="divide-y divide-[var(--hairline)] p-0 overflow-hidden">
          <div
            v-for="entry in totalBoard.entries"
            :key="entry.userId"
            class="flex items-center justify-between gap-3 px-4 py-3"
            :class="entry.userId === session.user?.id ? 'bg-[var(--accent)]/10' : ''"
          >
            <div class="flex min-w-0 items-center gap-3">
              <span
                class="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-bold tabular-nums"
                :class="
                  entry.rank === 1
                    ? 'bg-[var(--gold)]/25 text-[var(--gold-fg)] dark:text-[var(--gold)]'
                    : entry.rank <= 3
                      ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                      : 'bg-[var(--bg)] text-[var(--muted)]'
                "
              >
                {{ entry.rank }}
              </span>
              <div class="min-w-0">
                <p dir="auto" class="truncate text-sm font-semibold text-[var(--text)]">
                  {{ entry.name }}
                </p>
                <p class="text-xs text-[var(--muted)]">
                  {{ t('today.levelLabel', { level: entry.level }) }}
                </p>
              </div>
            </div>
            <span class="shrink-0 text-sm font-bold tabular-nums text-[var(--text)]">
              {{ t('learn.xpValue', { n: entry.xpTotal }) }}
            </span>
          </div>
        </Card>
      </template>
    </template>
  </div>
</template>
