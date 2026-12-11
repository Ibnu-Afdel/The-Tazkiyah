<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue'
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
const isPerfect = computed(
  () => props.totalQuestions > 0 && props.firstTryCorrect >= props.totalQuestions,
)
const celebrate = computed(
  () =>
    props.xpResult.levelUp ||
    props.xpResult.streak.event === 'milestone' ||
    props.xpResult.streak.event === 'streak_met' ||
    isPerfect.value,
)

const burstParticles = [
  { tx: '-62px', ty: '-44px', rot: '-42deg', delay: '40ms', shape: 'leaf', tone: 'accent' },
  { tx: '64px', ty: '-42px', rot: '48deg', delay: '60ms', shape: 'leaf', tone: 'gold' },
  { tx: '-36px', ty: '-66px', rot: '-20deg', delay: '80ms', shape: 'star', tone: 'gold' },
  { tx: '38px', ty: '-64px', rot: '25deg', delay: '90ms', shape: 'star', tone: 'accent' },
  { tx: '-76px', ty: '4px', rot: '-75deg', delay: '110ms', shape: 'dot', tone: 'gold' },
  { tx: '76px', ty: '6px', rot: '75deg', delay: '120ms', shape: 'dot', tone: 'accent' },
  { tx: '-50px', ty: '46px', rot: '-110deg', delay: '130ms', shape: 'dot', tone: 'accent' },
  { tx: '52px', ty: '44px', rot: '110deg', delay: '140ms', shape: 'dot', tone: 'gold' },
  { tx: '0px', ty: '-74px', rot: '180deg', delay: '50ms', shape: 'star', tone: 'gold' },
  { tx: '0px', ty: '60px', rot: '90deg', delay: '150ms', shape: 'dot', tone: 'accent' },
] as const

const previousLevelXp = Math.max(0, levelInfo.value.xpIntoLevel - props.xpResult.xp)
const animatedLevelXp = ref(previousLevelXp)
const displayedXp = ref(0)

let rafId: number | null = null
let barTimer: ReturnType<typeof setTimeout> | null = null

onMounted(() => {
  const reducedMotion =
    typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches

  if (reducedMotion) {
    displayedXp.value = props.xpResult.xp
    animatedLevelXp.value = levelInfo.value.xpIntoLevel
    return
  }

  const targetXp = props.xpResult.xp
  if (targetXp > 0) {
    const duration = 640
    const startTime = performance.now()
    const tick = (now: number) => {
      const progress = Math.min(1, (now - startTime) / duration)
      const eased = 1 - (1 - progress) ** 3
      displayedXp.value = Math.round(targetXp * eased)
      if (progress < 1) {
        rafId = requestAnimationFrame(tick)
      }
    }
    rafId = requestAnimationFrame(tick)
  }

  barTimer = setTimeout(() => {
    animatedLevelXp.value = levelInfo.value.xpIntoLevel
  }, 240)
})

onUnmounted(() => {
  if (rafId !== null) cancelAnimationFrame(rafId)
  if (barTimer !== null) clearTimeout(barTimer)
})
</script>

<template>
  <div class="space-y-4 py-4">
    <Card class="taz-stagger lattice-bg relative overflow-hidden space-y-4 p-6 text-center">
      <div class="relative mx-auto flex h-20 w-20 items-center justify-center">
        <span
          aria-hidden="true"
          class="taz-ring-pulse pointer-events-none absolute inset-1 rounded-full border-2 border-[var(--accent)]"
        />
        <span
          v-if="celebrate"
          aria-hidden="true"
          class="taz-ring-pulse pointer-events-none absolute inset-1 rounded-full border-2 border-[var(--gold)]"
          style="animation-delay: 140ms"
        />

        <span
          v-for="(p, idx) in burstParticles"
          :key="idx"
          aria-hidden="true"
          class="taz-burst-particle pointer-events-none absolute"
          :class="p.tone === 'gold' ? 'text-[var(--gold)]' : 'text-[var(--accent)]'"
          :style="{
            '--tx': p.tx,
            '--ty': p.ty,
            '--rot': p.rot,
            animationDelay: p.delay,
          }"
        >
          <svg v-if="p.shape === 'leaf'" viewBox="0 0 24 24" class="h-4 w-4" fill="currentColor">
            <path d="M12 2c4 3 6 7 4 12-4 1-8-1-9-5 0-3 2-5 5-7Z" />
          </svg>
          <svg
            v-else-if="p.shape === 'star'"
            viewBox="0 0 24 24"
            class="h-3.5 w-3.5"
            fill="currentColor"
          >
            <path d="M12 2l2.4 7.2L22 12l-7.6 2.8L12 22l-2.4-7.2L2 12l7.6-2.8L12 2Z" />
          </svg>
          <span v-else class="block h-2 w-2 rounded-full bg-current" />
        </span>

        <div
          class="taz-badge-pop relative flex h-16 w-16 items-center justify-center rounded-full bg-[var(--accent)] text-[var(--accent-fg)] shadow-[var(--shadow-float)]"
          :class="celebrate ? 'ring-4 ring-[var(--gold)]/35' : 'ring-4 ring-[var(--accent)]/20'"
        >
          <IconCheckCircle class="h-9 w-9" />
        </div>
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
        <Badge
          v-if="props.xpResult.xp > 0"
          tone="gold"
          class="taz-xp-glow px-4 py-1.5 text-base font-bold tabular-nums"
          style="animation-delay: 120ms"
        >
          {{ t('learn.xpEarned', { xp: displayedXp }) }}
        </Badge>
        <p v-else class="text-sm font-medium text-[var(--muted)]">{{ t('learn.xpReplay') }}</p>
      </div>
    </Card>

    <Card
      v-if="props.xpResult.breakdown.length > 0"
      class="taz-stagger space-y-2"
      style="animation-delay: 130ms"
    >
      <div
        v-for="(item, idx) in props.xpResult.breakdown"
        :key="item.reason"
        class="taz-stagger flex items-center justify-between text-sm"
        :style="{ animationDelay: `${160 + idx * 45}ms` }"
      >
        <span class="text-[var(--muted)]">{{ t(`learn.xpBreakdown.${item.reason}`) }}</span>
        <span class="font-semibold text-[var(--accent)] tabular-nums">
          {{ t('learn.xpEarned', { xp: item.xp }) }}
        </span>
      </div>
    </Card>

    <Card class="taz-stagger space-y-3" style="animation-delay: 240ms">
      <div class="flex items-center justify-between gap-2">
        <span class="text-sm font-bold">{{ t('me.level', { level: levelInfo.level }) }}</span>
        <Badge v-if="props.xpResult.levelUp" tone="accent" class="taz-badge-pop">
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
        class="taz-stagger flex items-center gap-2 rounded-[12px] bg-[var(--sand)] px-3 py-2 text-sm font-medium"
        style="animation-delay: 300ms"
      >
        <IconFlameFill class="taz-badge-pop h-4 w-4 shrink-0 text-[var(--flame)]" />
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

    <div class="taz-stagger space-y-2" style="animation-delay: 340ms">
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
