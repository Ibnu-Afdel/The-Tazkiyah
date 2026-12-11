<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import IconCheckCircle from '~icons/ph/check-circle'
import IconFlameFill from '~icons/ph/flame-fill'
import IconShareNetwork from '~icons/ph/share-network'
import { levelFromXp } from '@shared/levels'
import type { XpResult } from '@shared/types'
import Badge from '@/components/ui/Badge.vue'
import Button from '@/components/ui/Button.vue'
import Card from '@/components/ui/Card.vue'
import Progress from '@/components/ui/Progress.vue'
import ShareCardSheet from '@/components/ui/ShareCardSheet.vue'
import type { ShareCardSpec } from '@/lib/shareCard'
import { useSessionStore } from '@/stores/session'

interface Props {
  title: string
  firstTryCorrect: number
  totalQuestions: number
  xpResult: XpResult
  primaryActionLabel: string
}

const props = defineProps<Props>()
const emit = defineEmits<{
  done: []
}>()

const { t } = useI18n()
const session = useSessionStore()
const shareOpen = ref(false)
const shareUrl = computed(() => (typeof window !== 'undefined' ? window.location.origin : ''))
const shareSpec = computed<ShareCardSpec | null>(() => {
  if (!shareOpen.value) return null
  const h = session.dates?.hijri
  const dateLabel = h ? `${h.day} ${t(`hijriMonths.${h.monthKey}`)} ${h.year}` : ''
  return {
    kind: 'milestone',
    lang: session.user?.lang ?? 'en',
    brand: t('welcome.title'),
    tagline: t('app.tagline'),
    dateLabel,
    title: props.title,
    subtitle: t('learn.accuracy', {
      correct: props.firstTryCorrect,
      total: props.totalQuestions,
    }),
    xpBadge:
      props.xpResult.xp > 0
        ? t('learn.xpEarned', { xp: props.xpResult.xp })
        : t('me.level', { level: levelInfo.value.level }),
    stats: [
      {
        label: t('share.streakStat'),
        value: t('share.daysValue', { count: props.xpResult.streak.current }),
        tone: 'gold',
      },
      {
        label: t('share.xpStat'),
        value: String(props.xpResult.xpTotal),
        tone: 'accent',
      },
    ],
    footerUrl: shareUrl.value,
  }
})

const levelInfo = computed(() => levelFromXp(props.xpResult.xpTotal))
const celebrate = computed(
  () =>
    props.xpResult.levelUp ||
    props.xpResult.streak.event === 'milestone' ||
    props.xpResult.streak.event === 'streak_met',
)

const animatedLevelXp = ref(0)
onMounted(() => {
  requestAnimationFrame(() => {
    animatedLevelXp.value = levelInfo.value.xpIntoLevel
  })
})
</script>

<template>
  <div class="space-y-4 py-4">
    <Card class="taz-stagger lattice-bg relative overflow-hidden space-y-4 p-6 text-center">
      <div
        v-if="celebrate"
        aria-hidden="true"
        class="taz-pop pointer-events-none flex justify-center gap-3 text-[var(--accent)] opacity-75"
      >
        <svg viewBox="0 0 24 24" class="h-5 w-5" fill="currentColor">
          <path d="M12 2c4 3 6 7 4 12-4 1-8-1-9-5 0-3 2-5 5-7Z" />
        </svg>
        <svg viewBox="0 0 24 24" class="h-4 w-4 text-[var(--gold)]" fill="currentColor">
          <path d="M12 2c4 3 6 7 4 12-4 1-8-1-9-5 0-3 2-5 5-7Z" />
        </svg>
        <svg viewBox="0 0 24 24" class="h-5 w-5" fill="currentColor">
          <path d="M12 2c4 3 6 7 4 12-4 1-8-1-9-5 0-3 2-5 5-7Z" />
        </svg>
      </div>

      <div
        :class="
          celebrate
            ? 'taz-pop mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-[var(--accent)]/15 text-[var(--accent)]'
            : 'mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-[var(--accent)]/15 text-[var(--accent)]'
        "
      >
        <IconCheckCircle class="h-7 w-7" />
      </div>

      <div class="space-y-1">
        <h1 class="text-[22px] font-bold">{{ props.title }}</h1>
        <p class="text-sm text-[var(--muted)]">
          {{
            t('learn.accuracy', {
              correct: props.firstTryCorrect,
              total: props.totalQuestions,
            })
          }}
        </p>
      </div>

      <div class="pt-1">
        <Badge v-if="props.xpResult.xp > 0" tone="gold" class="px-4 py-1.5 text-base font-bold">
          {{ t('learn.xpEarned', { xp: props.xpResult.xp }) }}
        </Badge>
        <p v-else class="text-sm font-medium text-[var(--muted)]">{{ t('learn.xpReplay') }}</p>
      </div>
    </Card>

    <Card
      v-if="props.xpResult.breakdown.length > 0"
      class="taz-stagger space-y-2"
      style="animation-delay: 50ms"
    >
      <div
        v-for="item in props.xpResult.breakdown"
        :key="item.reason"
        class="flex items-center justify-between text-sm"
      >
        <span class="text-[var(--muted)]">{{ t(`learn.xpBreakdown.${item.reason}`) }}</span>
        <span class="font-semibold tabular-nums">{{ t('learn.xpEarned', { xp: item.xp }) }}</span>
      </div>
    </Card>

    <Card class="taz-stagger space-y-3" style="animation-delay: 100ms">
      <div class="flex items-center justify-between gap-2">
        <span class="text-sm font-bold">{{ t('me.level', { level: levelInfo.level }) }}</span>
        <Badge v-if="props.xpResult.levelUp" tone="accent">
          {{ t('learn.levelUp', { level: props.xpResult.level }) }}
        </Badge>
      </div>
      <Progress
        :value="animatedLevelXp"
        :max="Math.max(1, levelInfo.xpForNextLevel)"
        :label="t('me.level', { level: levelInfo.level })"
      />

      <div
        v-if="props.xpResult.streak.event"
        class="flex items-center gap-2 rounded-[12px] bg-[var(--sand)] px-3 py-2 text-sm font-medium"
      >
        <IconFlameFill class="h-4 w-4 shrink-0 text-[var(--flame)]" />
        <span v-if="props.xpResult.streak.event === 'milestone'">
          {{ t('learn.streakMilestone', { count: props.xpResult.streak.milestone }) }}
        </span>
        <span v-else>
          {{ t('learn.streakMet', { count: props.xpResult.streak.current }) }}
        </span>
      </div>

      <p
        v-if="props.xpResult.streak.freezeEarned"
        class="text-xs font-semibold text-[var(--accent)]"
      >
        {{ t('learn.freezeEarned') }}
      </p>
    </Card>

    <div class="taz-stagger space-y-2" style="animation-delay: 150ms">
      <Button block size="lg" @click="emit('done')">
        {{ props.primaryActionLabel }}
      </Button>
      <Button block variant="secondary" @click="shareOpen = true">
        <IconShareNetwork class="h-4 w-4" />
        <span>{{ t('share.title') }}</span>
      </Button>
    </div>

    <ShareCardSheet
      v-model:open="shareOpen"
      :spec="shareSpec"
      :share-title="props.title"
      :share-text="`${props.title} — ${t('learn.accuracy', { correct: props.firstTryCorrect, total: props.totalQuestions })}`"
      :share-url="shareUrl"
      file-name="tazkiyah-milestone.png"
    />
  </div>
</template>
