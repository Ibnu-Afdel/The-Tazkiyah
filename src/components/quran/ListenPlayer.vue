<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import IconArrowCounterClockwise from '~icons/ph/arrow-counter-clockwise'
import IconCaretDown from '~icons/ph/caret-down'
import IconPause from '~icons/ph/pause'
import IconPlay from '~icons/ph/play'
import Button from '@/components/ui/Button.vue'
import Card from '@/components/ui/Card.vue'
import Dialog from '@/components/ui/Dialog.vue'
import { loadListenTimings, loadQuranReciters, type ListenReciterItem } from '@/lib/quranContent'
import { useSessionStore } from '@/stores/session'

interface Props {
  surah: number
  surahName: string
  jumpToAyah?: number | null
}

const props = defineProps<Props>()
const emit = defineEmits<{
  'active-ayah': [ayah: number | null]
}>()

const { t } = useI18n()
const session = useSessionStore()

const audioEl = ref<HTMLAudioElement | null>(null)
const reciters = ref<ListenReciterItem[]>([])
const selectedReciterId = ref('alafasy')
const pickerOpen = ref(false)
const loadingMeta = ref(true)
const buffering = ref(false)
const audioError = ref(false)

const audioUrl = ref('')
const times = ref<Array<[number, number]>>([])
const usedFallback = ref(false)
const playing = ref(false)
const loop = ref(false)
const speed = ref(1)
const currentSec = ref(0)
const durationSec = ref(0)
const lastEmittedAyah = ref<number | null>(null)

const speeds = [0.75, 1, 1.25, 1.5]

const popularReciters = computed(() => reciters.value.filter((r) => r.popular))
const otherReciters = computed(() => reciters.value.filter((r) => !r.popular))
const chosenReciter = computed(
  () => reciters.value.find((r) => r.id === selectedReciterId.value) ?? reciters.value[0] ?? null,
)

function reciterDisplayName(r: ListenReciterItem): string {
  return session.user?.lang === 'ar' ? r.nameAr : r.name
}

function formatSec(sec: number): string {
  if (!Number.isFinite(sec) || sec <= 0) return '0:00'
  const whole = Math.floor(sec)
  const mins = Math.floor(whole / 60)
  const secs = whole % 60
  return `${mins}:${String(secs).padStart(2, '0')}`
}

async function resolveAudioForSurah(): Promise<void> {
  if (reciters.value.length === 0) return
  loadingMeta.value = true
  audioError.value = false
  playing.value = false
  emit('active-ayah', null)
  lastEmittedAyah.value = null

  try {
    const reciter = chosenReciter.value
    const isMissing = reciter ? reciter.missingSurahs.includes(props.surah) : false
    const effectiveId = !reciter || isMissing ? 'alafasy' : reciter.id
    usedFallback.value = Boolean(reciter && reciter.id !== 'alafasy' && isMissing)

    const timingsFile = await loadListenTimings(effectiveId, session.contentVersion)
    const entry = timingsFile.surahs[String(props.surah)]
    if (!entry) {
      throw new Error('Missing surah audio')
    }
    audioUrl.value = entry.url
    times.value = entry.times
    currentSec.value = 0
    durationSec.value = 0
    if (props.jumpToAyah) {
      await nextTick()
      seekToAyah(props.jumpToAyah)
    }
  } catch {
    audioError.value = true
  } finally {
    loadingMeta.value = false
  }
}

function updateMediaSession(): void {
  if (typeof navigator === 'undefined' || !('mediaSession' in navigator)) return
  const recName = chosenReciter.value ? reciterDisplayName(chosenReciter.value) : ''
  navigator.mediaSession.metadata = new MediaMetadata({
    title: props.surahName,
    artist: recName,
    album: t('app.name'),
  })
  navigator.mediaSession.setActionHandler('play', () => {
    void audioEl.value?.play()
  })
  navigator.mediaSession.setActionHandler('pause', () => {
    audioEl.value?.pause()
  })
  navigator.mediaSession.setActionHandler('previoustrack', () => {
    const cur = lastEmittedAyah.value ?? 1
    seekToAyah(Math.max(1, cur - 1))
  })
  navigator.mediaSession.setActionHandler('nexttrack', () => {
    const cur = lastEmittedAyah.value ?? 1
    seekToAyah(Math.min(times.value.length, cur + 1))
  })
}

function seekToAyah(ayahNum: number): void {
  const el = audioEl.value
  const range = times.value[ayahNum - 1]
  if (!el || !range) return
  el.currentTime = range[0] / 1000
  if (el.paused) {
    void el.play().catch(() => {
      audioError.value = true
    })
  }
}

async function togglePlay(): Promise<void> {
  const el = audioEl.value
  if (!el || !audioUrl.value) return
  audioError.value = false
  if (el.paused) {
    try {
      el.playbackRate = speed.value
      el.loop = loop.value
      updateMediaSession()
      await el.play()
    } catch {
      audioError.value = true
    }
  } else {
    el.pause()
  }
}

function setSpeed(next: number): void {
  speed.value = next
  if (audioEl.value) {
    audioEl.value.playbackRate = next
  }
}

function toggleLoop(): void {
  loop.value = !loop.value
  if (audioEl.value) {
    audioEl.value.loop = loop.value
  }
}

function handleSeek(e: Event): void {
  const target = e.target as HTMLInputElement
  const val = Number(target.value)
  if (audioEl.value && Number.isFinite(val)) {
    audioEl.value.currentTime = val
  }
}

function onTimeUpdate(): void {
  const el = audioEl.value
  if (!el) return
  currentSec.value = el.currentTime
  const ms = el.currentTime * 1000
  const idx = times.value.findIndex(([start, end]) => ms >= start && ms < end)
  const ayah = idx >= 0 ? idx + 1 : null
  if (ayah !== lastEmittedAyah.value) {
    lastEmittedAyah.value = ayah
    emit('active-ayah', ayah)
  }
}

function onEnded(): void {
  if (!loop.value) {
    playing.value = false
    emit('active-ayah', null)
    lastEmittedAyah.value = null
  }
}

function selectReciter(id: string): void {
  selectedReciterId.value = id
  pickerOpen.value = false
  void resolveAudioForSurah()
}

onMounted(async () => {
  try {
    const file = await loadQuranReciters(session.contentVersion)
    reciters.value = file.listen
    await resolveAudioForSurah()
  } catch {
    audioError.value = true
    loadingMeta.value = false
  }
})

watch(
  () => props.surah,
  () => {
    void resolveAudioForSurah()
  },
)

watch(
  () => props.jumpToAyah,
  (ayah) => {
    if (ayah) seekToAyah(ayah)
  },
)

onUnmounted(() => {
  audioEl.value?.pause()
  emit('active-ayah', null)
})
</script>

<template>
  <Card class="space-y-3">
    <audio
      ref="audioEl"
      :src="audioUrl || undefined"
      preload="metadata"
      @play="playing = true"
      @pause="playing = false"
      @waiting="buffering = true"
      @playing="buffering = false"
      @canplay="buffering = false"
      @loadedmetadata="durationSec = audioEl?.duration ?? 0"
      @timeupdate="onTimeUpdate"
      @ended="onEnded"
      @error="audioError = true"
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

      <div class="flex items-center gap-1.5">
        <button
          type="button"
          :aria-label="t('quran.loopLabel')"
          class="inline-flex min-h-[44px] items-center gap-1 rounded-[12px] border px-3 text-xs font-semibold transition-colors"
          :class="
            loop
              ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
              : 'border-[var(--hairline)] bg-[var(--bg)] text-[var(--muted)]'
          "
          @click="toggleLoop"
        >
          <IconArrowCounterClockwise class="h-3.5 w-3.5" />
          <span>{{ t('quran.loopLabel') }}</span>
        </button>
      </div>
    </div>

    <p v-if="usedFallback" class="text-xs text-[var(--muted)]">
      {{ t('quran.fallbackReciterNotice') }}
    </p>
    <p v-if="audioError" class="text-xs text-[var(--danger)]">{{ t('quran.audioError') }}</p>
    <p v-else-if="buffering" class="text-xs text-[var(--muted)]">{{ t('quran.buffering') }}</p>

    <!-- Main controls -->
    <div class="flex items-center gap-3">
      <Button
        size="sm"
        :aria-label="playing ? t('quran.pause') : t('quran.play')"
        :disabled="loadingMeta || !audioUrl"
        @click="togglePlay"
      >
        <IconPause v-if="playing" class="h-4 w-4" />
        <IconPlay v-else class="h-4 w-4" />
        <span>{{ playing ? t('quran.pause') : t('quran.play') }}</span>
      </Button>

      <div class="flex min-h-[44px] flex-1 items-center">
        <input
          type="range"
          min="0"
          :max="Math.max(1, Math.floor(durationSec))"
          :value="Math.floor(currentSec)"
          :aria-label="t('quran.listenMode')"
          class="h-6 w-full accent-[var(--accent)]"
          @input="handleSeek"
        />
      </div>

      <span dir="ltr" class="text-xs font-medium tabular-nums text-[var(--muted)]">
        {{ formatSec(currentSec) }} / {{ formatSec(durationSec) }}
      </span>
    </div>

    <!-- Speed selector -->
    <div class="flex flex-wrap items-center gap-1.5">
      <span class="text-xs text-[var(--muted)]">{{ t('quran.speedLabel') }}</span>
      <button
        v-for="s in speeds"
        :key="s"
        type="button"
        class="min-h-[44px] min-w-[44px] rounded-full border px-3 text-xs font-semibold tabular-nums"
        :class="
          speed === s
            ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
            : 'border-[var(--hairline)] bg-[var(--bg)] text-[var(--text)]'
        "
        @click="setSpeed(s)"
      >
        <span dir="ltr">{{ `${s}x` }}</span>
      </button>
    </div>

    <!-- Reciter picker dialog -->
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
