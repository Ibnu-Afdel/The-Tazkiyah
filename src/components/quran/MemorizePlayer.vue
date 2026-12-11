<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import IconArrowCounterClockwise from '~icons/ph/arrow-counter-clockwise'
import IconCaretDown from '~icons/ph/caret-down'
import IconPause from '~icons/ph/pause'
import IconPlay from '~icons/ph/play'
import Badge from '@/components/ui/Badge.vue'
import Button from '@/components/ui/Button.vue'
import Card from '@/components/ui/Card.vue'
import Dialog from '@/components/ui/Dialog.vue'
import {
  buildMemorizeAudioUrl,
  loadQuranReciters,
  type MemorizeReciterItem,
  type QuranAyahItem,
} from '@/lib/quranContent'
import { useSessionStore } from '@/stores/session'

interface Props {
  surahName: string
  ayahs: QuranAyahItem[]
}

const props = defineProps<Props>()
const emit = defineEmits<{
  'active-ayah': [ayah: number | null]
}>()

const { t } = useI18n()
const session = useSessionStore()

const audioA = ref<HTMLAudioElement | null>(null)
const audioB = ref<HTMLAudioElement | null>(null)
const activeSlot = ref<'a' | 'b'>('a')

const reciters = ref<MemorizeReciterItem[]>([])
const urlPattern = ref('')
const selectedReciterId = ref('ar.alafasy')
const pickerOpen = ref(false)

const fromAyah = ref(1)
const toAyah = ref(Math.max(1, props.ayahs.length))
const repeatCount = ref<number>(3)
const pauseMode = ref<'off' | '3' | '5' | '10' | 'match'>('3')
const loopRange = ref(true)

const playing = ref(false)
const buffering = ref(false)
const audioError = ref(false)
const pausingGap = ref(false)
const currentIndex = ref(0) // 0-based index into props.ayahs
const currentRep = ref(1)

let pauseTimer: ReturnType<typeof setTimeout> | null = null

const repeatOptions = [1, 2, 3, 5, 10]
const pauseOptions: Array<{
  id: 'off' | '3' | '5' | '10' | 'match'
  labelKey: string
  sec?: number
}> = [
  { id: 'off', labelKey: 'quran.pauseOff' },
  { id: '3', labelKey: 'quran.pauseSeconds', sec: 3 },
  { id: '5', labelKey: 'quran.pauseSeconds', sec: 5 },
  { id: '10', labelKey: 'quran.pauseSeconds', sec: 10 },
  { id: 'match', labelKey: 'quran.pauseMatch' },
]

const popularReciters = computed(() => reciters.value.filter((r) => r.popular))
const otherReciters = computed(() => reciters.value.filter((r) => !r.popular))
const chosenReciter = computed(
  () => reciters.value.find((r) => r.id === selectedReciterId.value) ?? reciters.value[0] ?? null,
)

function reciterDisplayName(r: MemorizeReciterItem): string {
  return session.user?.lang === 'ar' ? r.nameAr : r.name
}

function activeAudioEl(): HTMLAudioElement | null {
  return activeSlot.value === 'a' ? audioA.value : audioB.value
}

function standbyAudioEl(): HTMLAudioElement | null {
  return activeSlot.value === 'a' ? audioB.value : audioA.value
}

function clearPauseTimer(): void {
  if (pauseTimer) {
    clearTimeout(pauseTimer)
    pauseTimer = null
  }
  pausingGap.value = false
}

function urlForIndex(idx: number): string | null {
  const ayah = props.ayahs[idx]
  if (!ayah || !chosenReciter.value || !urlPattern.value) return null
  return buildMemorizeAudioUrl(urlPattern.value, chosenReciter.value, ayah.g)
}

function nextTarget(idx: number, rep: number): { idx: number; rep: number } | null {
  const minIdx = Math.max(0, fromAyah.value - 1)
  const maxIdx = Math.min(props.ayahs.length - 1, Math.max(minIdx, toAyah.value - 1))
  if (rep < repeatCount.value) {
    return { idx, rep: rep + 1 }
  }
  if (idx < maxIdx) {
    return { idx: idx + 1, rep: 1 }
  }
  if (loopRange.value) {
    return { idx: minIdx, rep: 1 }
  }
  return null
}

function preloadStandby(): void {
  const next = nextTarget(currentIndex.value, currentRep.value)
  const standby = standbyAudioEl()
  if (!next || !standby) return
  const nextUrl = urlForIndex(next.idx)
  if (nextUrl && standby.src !== nextUrl) {
    standby.src = nextUrl
    standby.load()
  }
}

async function playCurrent(): Promise<void> {
  const el = activeAudioEl()
  const url = urlForIndex(currentIndex.value)
  if (!el || !url) return

  audioError.value = false
  if (el.src !== url) {
    el.src = url
  }
  const ayah = props.ayahs[currentIndex.value]
  emit('active-ayah', ayah?.n ?? null)
  preloadStandby()

  if (typeof navigator !== 'undefined' && 'mediaSession' in navigator) {
    navigator.mediaSession.metadata = new MediaMetadata({
      title: `${props.surahName} (${ayah?.n ?? 1})`,
      artist: chosenReciter.value ? reciterDisplayName(chosenReciter.value) : '',
      album: t('app.name'),
    })
    navigator.mediaSession.setActionHandler('play', () => {
      if (!playing.value) void togglePlay()
    })
    navigator.mediaSession.setActionHandler('pause', () => {
      pausePlayback()
    })
  }

  try {
    await el.play()
    playing.value = true
  } catch {
    audioError.value = true
    playing.value = false
  }
}

function pausePlayback(): void {
  clearPauseTimer()
  playing.value = false
  activeAudioEl()?.pause()
  standbyAudioEl()?.pause()
}

async function togglePlay(): Promise<void> {
  if (playing.value) {
    pausePlayback()
    return
  }
  const minIdx = Math.max(0, fromAyah.value - 1)
  const maxIdx = Math.min(props.ayahs.length - 1, Math.max(minIdx, toAyah.value - 1))
  if (currentIndex.value < minIdx || currentIndex.value > maxIdx) {
    currentIndex.value = minIdx
    currentRep.value = 1
  }
  await playCurrent()
}

function handleEnded(slot: 'a' | 'b'): void {
  if (slot !== activeSlot.value || !playing.value) return
  const el = activeAudioEl()
  const ayahDuration = el && Number.isFinite(el.duration) ? el.duration : 4

  let gapMs = 0
  if (pauseMode.value === 'match') {
    gapMs = Math.min(30_000, Math.round(ayahDuration * 1000))
  } else if (pauseMode.value !== 'off') {
    gapMs = Number(pauseMode.value) * 1000
  }

  const advance = () => {
    pausingGap.value = false
    const next = nextTarget(currentIndex.value, currentRep.value)
    if (!next) {
      playing.value = false
      currentIndex.value = Math.max(0, fromAyah.value - 1)
      currentRep.value = 1
      emit('active-ayah', null)
      return
    }

    const switchingAyah = next.idx !== currentIndex.value
    currentIndex.value = next.idx
    currentRep.value = next.rep
    if (switchingAyah) {
      activeSlot.value = activeSlot.value === 'a' ? 'b' : 'a'
    }
    void playCurrent()
  }

  if (gapMs > 0) {
    pausingGap.value = true
    pauseTimer = setTimeout(advance, gapMs)
  } else {
    advance()
  }
}

function selectReciter(id: string): void {
  selectedReciterId.value = id
  pickerOpen.value = false
  if (playing.value) {
    pausePlayback()
  }
}

onMounted(async () => {
  try {
    const file = await loadQuranReciters(session.contentVersion)
    reciters.value = file.memorize.reciters
    urlPattern.value = file.memorize.urlPattern
    if (reciters.value.length > 0) {
      selectedReciterId.value = reciters.value[0]!.id
    }
  } catch {
    audioError.value = true
  }
})

watch(
  () => props.ayahs.length,
  (len) => {
    pausePlayback()
    fromAyah.value = 1
    toAyah.value = Math.max(1, len)
    currentIndex.value = 0
    currentRep.value = 1
  },
)

onUnmounted(() => {
  pausePlayback()
  emit('active-ayah', null)
})
</script>

<template>
  <Card class="space-y-3">
    <!-- Two alternating <audio> elements for seamless ayah preloading -->
    <audio
      ref="audioA"
      preload="auto"
      @waiting="activeSlot === 'a' && (buffering = true)"
      @playing="activeSlot === 'a' && (buffering = false)"
      @canplay="activeSlot === 'a' && (buffering = false)"
      @ended="handleEnded('a')"
      @error="activeSlot === 'a' && (audioError = true)"
    />
    <audio
      ref="audioB"
      preload="auto"
      @waiting="activeSlot === 'b' && (buffering = true)"
      @playing="activeSlot === 'b' && (buffering = false)"
      @canplay="activeSlot === 'b' && (buffering = false)"
      @ended="handleEnded('b')"
      @error="activeSlot === 'b' && (audioError = true)"
    />

    <div class="flex flex-wrap items-center justify-between gap-2">
      <button
        type="button"
        class="inline-flex min-h-[44px] max-w-full items-center gap-1.5 rounded-[12px] border border-[var(--hairline)] bg-[var(--bg)] px-3 text-xs font-semibold text-[var(--text)]"
        @click="pickerOpen = true"
      >
        <span class="truncate">{{
          chosenReciter ? reciterDisplayName(chosenReciter) : t('quran.reciterLabel')
        }}</span>
        <IconCaretDown class="h-3.5 w-3.5 shrink-0 text-[var(--muted)]" />
      </button>

      <div class="flex shrink-0 items-center gap-2">
        <Badge tone="neutral">
          <span dir="ltr">
            {{ `${props.ayahs[currentIndex]?.n ?? 1} · ${currentRep}/${repeatCount}` }}
          </span>
        </Badge>
        <button
          type="button"
          :aria-label="t('quran.loopLabel')"
          class="inline-flex min-h-[44px] items-center gap-1 rounded-[12px] border px-3 text-xs font-semibold transition-colors"
          :class="
            loopRange
              ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
              : 'border-[var(--hairline)] bg-[var(--bg)] text-[var(--muted)]'
          "
          @click="loopRange = !loopRange"
        >
          <IconArrowCounterClockwise class="h-3.5 w-3.5" />
          <span>{{ t('quran.loopLabel') }}</span>
        </button>
      </div>
    </div>

    <div class="grid grid-cols-2 gap-2">
      <label
        class="flex min-h-[44px] items-center justify-between gap-1 rounded-[12px] border border-[var(--hairline)] bg-[var(--bg)] px-3 text-xs"
      >
        <span class="shrink-0 text-[var(--muted)]">{{ t('quran.fromAyah') }}</span>
        <input
          v-model.number="fromAyah"
          type="number"
          inputmode="numeric"
          enterkeyhint="done"
          min="1"
          :max="toAyah"
          class="min-h-[44px] min-w-[44px] flex-1 bg-transparent text-end text-base font-bold tabular-nums text-[var(--text)]"
        />
      </label>
      <label
        class="flex min-h-[44px] items-center justify-between gap-1 rounded-[12px] border border-[var(--hairline)] bg-[var(--bg)] px-3 text-xs"
      >
        <span class="shrink-0 text-[var(--muted)]">{{ t('quran.toAyah') }}</span>
        <input
          v-model.number="toAyah"
          type="number"
          inputmode="numeric"
          enterkeyhint="done"
          :min="fromAyah"
          :max="props.ayahs.length"
          class="min-h-[44px] min-w-[44px] flex-1 bg-transparent text-end text-base font-bold tabular-nums text-[var(--text)]"
        />
      </label>
    </div>

    <div class="space-y-1.5">
      <p class="text-xs text-[var(--muted)]">{{ t('quran.repeatLabel') }}</p>
      <div class="flex flex-wrap gap-1.5">
        <button
          v-for="rep in repeatOptions"
          :key="rep"
          type="button"
          class="min-h-[44px] min-w-[44px] rounded-full border px-3 text-xs font-semibold tabular-nums"
          :class="
            repeatCount === rep
              ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
              : 'border-[var(--hairline)] bg-[var(--bg)] text-[var(--text)]'
          "
          @click="repeatCount = rep"
        >
          <span dir="ltr">{{ `${rep}x` }}</span>
        </button>
      </div>
    </div>

    <div class="space-y-1.5">
      <p class="text-xs text-[var(--muted)]">{{ t('quran.pauseAfterLabel') }}</p>
      <div class="flex flex-wrap gap-1.5">
        <button
          v-for="opt in pauseOptions"
          :key="opt.id"
          type="button"
          class="min-h-[44px] min-w-[44px] rounded-full border px-3.5 text-xs font-semibold"
          :class="
            pauseMode === opt.id
              ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
              : 'border-[var(--hairline)] bg-[var(--bg)] text-[var(--text)]'
          "
          @click="pauseMode = opt.id"
        >
          {{ opt.sec ? t(opt.labelKey, { sec: opt.sec }) : t(opt.labelKey) }}
        </button>
      </div>
    </div>

    <p v-if="audioError" class="text-xs text-[var(--danger)]">{{ t('quran.audioError') }}</p>
    <p v-else-if="buffering || pausingGap" class="text-xs text-[var(--muted)]">
      {{ buffering ? t('quran.buffering') : t('quran.pauseAfterLabel') }}
    </p>

    <Button block size="sm" @click="togglePlay">
      <IconPause v-if="playing" class="h-4 w-4" />
      <IconPlay v-else class="h-4 w-4" />
      <span>{{ playing ? t('quran.pause') : t('quran.play') }}</span>
    </Button>

    <Dialog v-model:open="pickerOpen" :title="t('quran.reciterLabel')">
      <div class="mt-3 max-h-[60dvh] space-y-4 overflow-y-auto overscroll-contain">
        <div v-if="popularReciters.length > 0" class="space-y-1.5">
          <p class="text-xs font-semibold uppercase tracking-wide text-[var(--muted)]">
            {{ t('quran.popularReciters') }}
          </p>
          <button
            v-for="r in popularReciters"
            :key="r.id"
            type="button"
            class="flex min-h-[44px] w-full items-center justify-between rounded-[12px] border px-3 py-2 text-start text-sm font-semibold"
            :class="
              selectedReciterId === r.id
                ? 'border-[var(--accent)] bg-[var(--accent)]/12 text-[var(--accent)]'
                : 'border-[var(--hairline)] bg-[var(--bg)] text-[var(--text)]'
            "
            @click="selectReciter(r.id)"
          >
            <span>{{ reciterDisplayName(r) }}</span>
          </button>
        </div>

        <div v-if="otherReciters.length > 0" class="space-y-1.5">
          <p class="text-xs font-semibold uppercase tracking-wide text-[var(--muted)]">
            {{ t('quran.otherReciters') }}
          </p>
          <button
            v-for="r in otherReciters"
            :key="r.id"
            type="button"
            class="flex min-h-[44px] w-full items-center justify-between rounded-[12px] border px-3 py-2 text-start text-sm font-semibold"
            :class="
              selectedReciterId === r.id
                ? 'border-[var(--accent)] bg-[var(--accent)]/12 text-[var(--accent)]'
                : 'border-[var(--hairline)] bg-[var(--bg)] text-[var(--text)]'
            "
            @click="selectReciter(r.id)"
          >
            <span>{{ reciterDisplayName(r) }}</span>
          </button>
        </div>
      </div>
    </Dialog>
  </Card>
</template>
