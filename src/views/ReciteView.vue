<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute, useRouter } from 'vue-router'
import { toast } from 'vue-sonner'
import IconArrowSquareOut from '~icons/ph/arrow-square-out'
import IconBookOpen from '~icons/ph/book-open'
import IconCheck from '~icons/ph/check-bold'
import IconLoading from '~icons/ph/circle-notch-bold'
import IconPause from '~icons/ph/pause-fill'
import IconPlay from '~icons/ph/play-fill'
import {
  isInline,
  passageLabel,
  passageSpan,
  RECITATION_OCCASIONS,
  type RecitationItem,
  type RecitationOccasion,
  type RecitationsFile,
} from '@shared/recitations'
import Badge from '@/components/ui/Badge.vue'
import Button from '@/components/ui/Button.vue'
import Card from '@/components/ui/Card.vue'
import Skeleton from '@/components/ui/Skeleton.vue'
import { createAyahQueue } from '@/lib/ayahQueue'
import { ensureQuranFont } from '@/lib/fonts'
import { startReading } from '@/lib/quranSync'
import {
  buildMemorizeAudioUrl,
  loadQuranIndex,
  loadQuranReciters,
  loadSurahText,
  type QuranAyahItem,
  type QuranRecitersFile,
  type QuranSurahMeta,
} from '@/lib/quranContent'
import {
  loadRecitations,
  loadReciteProgress,
  reciteProgress,
  toggleDone,
  useCurrentOccasion,
} from '@/lib/recite'
import { useSessionStore } from '@/stores/session'

const { t } = useI18n()
const route = useRoute()
const router = useRouter()
const session = useSessionStore()
const currentOccasion = useCurrentOccasion()

const loading = ref(true)
const failed = ref(false)
const file = ref<RecitationsFile | null>(null)
const surahMeta = ref<Map<number, QuranSurahMeta>>(new Map())
const surahText = ref<Map<number, QuranAyahItem[]>>(new Map())
const reciters = ref<QuranRecitersFile | null>(null)

function isOccasion(v: unknown): v is RecitationOccasion {
  return typeof v === 'string' && (RECITATION_OCCASIONS as readonly string[]).includes(v)
}

const occasion = ref<RecitationOccasion>(
  isOccasion(route.query.o) ? route.query.o : currentOccasion.value,
)

const lang = computed(() => session.user?.lang ?? 'en')
const occasions = computed(() => file.value?.occasions ?? [])
const items = computed<RecitationItem[]>(
  () => occasions.value.find((o) => o.id === occasion.value)?.items ?? [],
)
const doneList = computed(() => reciteProgress.value.done[occasion.value] ?? [])

function doneCount(id: RecitationOccasion): number {
  return reciteProgress.value.done[id]?.length ?? 0
}

function itemCount(id: RecitationOccasion): number {
  return occasions.value.find((o) => o.id === id)?.items.length ?? 0
}

function surahName(n: number): string {
  const meta = surahMeta.value.get(n)
  if (!meta) return String(n)
  return lang.value === 'ar' ? meta.nameAr : meta.name
}

function itemTitle(item: RecitationItem): string {
  return item.passages
    .map((p) => passageLabel(p, surahName(p.surah), t('recite.ayatAlKursi')))
    .join(' · ')
}

function virtueText(item: RecitationItem): string {
  if (lang.value === 'ar' && item.virtue.ar) return item.virtue.ar
  if (lang.value === 'am' && item.virtue.am) return item.virtue.am
  return item.virtue.en
}

function sourceText(item: RecitationItem): string {
  return lang.value === 'ar' && item.sourceAr ? item.sourceAr : item.source
}

function ayahCount(n: number): number {
  return surahMeta.value.get(n)?.ayahs ?? 0
}

function itemIsInline(item: RecitationItem): boolean {
  return item.passages.every((p) => isInline(p, ayahCount(p.surah)))
}

function passageAyahs(item: RecitationItem): Array<{ surah: number; ayahs: QuranAyahItem[] }> {
  return item.passages.map((p) => {
    const all = surahText.value.get(p.surah) ?? []
    const { from, to } = passageSpan(p, ayahCount(p.surah))
    return { surah: p.surah, ayahs: all.filter((a) => a.n >= from && a.n <= to) }
  })
}

function translationOf(ayah: QuranAyahItem): string {
  return lang.value === 'am' ? ayah.am : ayah.en
}

function toArabicDigits(num: number): string {
  return String(num).replace(/\d/g, (d) => '٠١٢٣٤٥٦٧٨٩'[Number(d)] ?? d)
}

function openReader(item: RecitationItem): void {
  const p = item.passages[0]
  if (!p) return
  void router.push({ path: `/quran/${p.surah}`, query: p.from ? { ayah: String(p.from) } : {} })
}

async function loadSurahsFor(list: RecitationItem[]): Promise<void> {
  const needed = new Set<number>()
  for (const item of list) {
    if (!itemIsInline(item)) continue
    for (const p of item.passages) if (!surahText.value.has(p.surah)) needed.add(p.surah)
  }
  const loaded = await Promise.all(
    [...needed].map(
      async (n) => [n, (await loadSurahText(n, session.contentVersion)).ayahs] as const,
    ),
  )
  if (loaded.length === 0) return
  const next = new Map(surahText.value)
  for (const [n, ayahs] of loaded) next.set(n, ayahs)
  surahText.value = next
}

async function load(): Promise<void> {
  loading.value = true
  failed.value = false
  try {
    const version = session.contentVersion
    const [rec, index] = await Promise.all([
      loadRecitations(version),
      loadQuranIndex(version),
      ensureQuranFont(),
    ])
    file.value = rec
    surahMeta.value = new Map(index.surahs.map((s) => [s.n, s]))
    await loadSurahsFor(items.value)
  } catch {
    failed.value = true
  } finally {
    loading.value = false
  }
}

function selectOccasion(id: RecitationOccasion): void {
  stopAudio()
  occasion.value = id
  counts.value = {}
  void router.replace({ query: { o: id } })
  void loadSurahsFor(items.value).catch(() => {
    failed.value = true
  })
}

const reportRead = startReading()

/** Toggles a card; finishing one read on its card reports its ayahs to Quran.com. */
function markDone(index: number, item: RecitationItem): void {
  const finishing = !doneList.value.includes(index)
  toggleDone(occasion.value, index)
  if (!finishing || !itemIsInline(item)) return
  reportRead(item.passages.map((p) => ({ surah: p.surah, ...passageSpan(p, ayahCount(p.surah)) })))
}

// Tap counter for items recited several times (the Mu'awwidhat 3×).
const counts = ref<Record<number, number>>({})

function tapCount(index: number, item: RecitationItem): void {
  const target = item.repeat ?? 1
  const next = Math.min(target, (counts.value[index] ?? 0) + 1)
  counts.value = { ...counts.value, [index]: next }
  if ('vibrate' in navigator) navigator.vibrate(12)
  if (next >= target && !doneList.value.includes(index)) markDone(index, item)
}

// Audio: the item's ayahs, one recording each, by the Memorize reciter.
const playingIndex = ref<number | null>(null)
const playingKey = ref<string | null>(null)
const buffering = ref(false)
let queueKeys: string[] = []

const queue = createAyahQueue({
  ayah(i) {
    playingKey.value = queueKeys[i] ?? null
  },
  ended() {
    playingIndex.value = null
    playingKey.value = null
    buffering.value = false
  },
  error() {
    stopAudio()
    toast.error(t('quran.audioError'))
  },
  buffering(waiting) {
    buffering.value = waiting
  },
})

function stopAudio(): void {
  queue.stop()
  playingIndex.value = null
  playingKey.value = null
  buffering.value = false
}

async function togglePlay(index: number, item: RecitationItem): Promise<void> {
  if (playingIndex.value === index) {
    stopAudio()
    return
  }
  stopAudio()
  try {
    reciters.value ??= await loadQuranReciters(session.contentVersion)
  } catch {
    toast.error(t('quran.audioError'))
    return
  }
  const memorize = reciters.value.memorize
  const reciter = memorize.reciters.find((r) => r.id === 'ar.alafasy') ?? memorize.reciters[0]
  if (!reciter) return
  const urls: string[] = []
  queueKeys = []
  for (let round = 0; round < (item.repeat ?? 1); round++) {
    for (const part of passageAyahs(item)) {
      for (const ayah of part.ayahs) {
        urls.push(buildMemorizeAudioUrl(memorize.urlPattern, reciter, ayah.g))
        queueKeys.push(`${part.surah}:${ayah.n}`)
      }
    }
  }
  playingIndex.value = index
  buffering.value = true
  queue.play(urls)
}

watch(
  () => session.dates?.localDate,
  (date) => {
    if (date) loadReciteProgress(date)
  },
  { immediate: true },
)

onMounted(() => {
  void load()
})

onUnmounted(() => {
  queue.stop()
})
</script>

<template>
  <div class="space-y-4">
    <p class="text-sm text-[var(--muted)]">{{ t('recite.intro') }}</p>

    <template v-if="loading">
      <Skeleton class="h-11 w-full rounded-full" />
      <Skeleton class="h-56 w-full rounded-[20px]" />
      <Skeleton class="h-40 w-full rounded-[20px]" />
    </template>

    <Card v-else-if="failed" class="space-y-3 text-center">
      <p class="text-sm text-[var(--muted)]">{{ t('recite.loadError') }}</p>
      <Button size="sm" variant="secondary" @click="load">{{ t('recite.retry') }}</Button>
    </Card>

    <template v-else>
      <div
        class="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none]"
        role="tablist"
        :aria-label="t('recite.title')"
      >
        <button
          v-for="o in occasions"
          :key="o.id"
          type="button"
          role="tab"
          :aria-selected="occasion === o.id"
          class="press-row inline-flex min-h-[44px] shrink-0 items-center gap-2 rounded-full border px-4 text-sm font-semibold transition-colors"
          :class="
            occasion === o.id
              ? 'border-[var(--accent)] bg-[var(--accent)] text-white'
              : 'border-[var(--hairline)] bg-[var(--surface)] text-[var(--text)] hover:bg-[var(--surface-2)]'
          "
          @click="selectOccasion(o.id)"
        >
          <span
            v-if="o.id === currentOccasion"
            class="h-1.5 w-1.5 rounded-full"
            :class="occasion === o.id ? 'bg-white' : 'bg-[var(--accent)]'"
            :title="t('recite.now')"
          />
          <span>{{ t(`recite.occasion.${o.id}`) }}</span>
          <span
            class="text-xs tabular-nums"
            :class="occasion === o.id ? 'text-white/80' : 'text-[var(--muted)]'"
            >{{ doneCount(o.id) }}/{{ itemCount(o.id) }}</span
          >
        </button>
      </div>

      <div
        class="flex items-center justify-between gap-2 text-xs font-semibold text-[var(--muted)]"
      >
        <span>{{ t(`recite.occasion.${occasion}`) }}</span>
        <span
          class="tabular-nums"
          :class="doneList.length === items.length ? 'text-[var(--accent)]' : ''"
        >
          {{
            doneList.length === items.length
              ? t('recite.allDone')
              : t('recite.doneToday', { done: doneList.length, total: items.length })
          }}
        </span>
      </div>

      <Card
        v-for="(item, index) in items"
        :key="`${occasion}-${index}`"
        class="space-y-3 transition-colors"
        :class="doneList.includes(index) ? 'border-[var(--accent)]/40' : ''"
      >
        <div class="flex items-start justify-between gap-3">
          <h2 dir="auto" class="min-w-0 text-base font-bold text-[var(--text)]">
            {{ itemTitle(item) }}
          </h2>
          <Badge v-if="(item.repeat ?? 1) > 1" tone="accent" class="shrink-0">
            {{ t('recite.times', { n: item.repeat }) }}
          </Badge>
        </div>

        <template v-if="itemIsInline(item)">
          <div
            v-for="part in passageAyahs(item)"
            :key="part.surah"
            class="space-y-2 rounded-[14px] bg-[var(--bg)] p-3"
          >
            <p
              lang="ar"
              dir="rtl"
              class="font-quran text-center text-[22px] leading-[2.05] text-[var(--text)]"
            >
              <template v-for="ayah in part.ayahs" :key="ayah.n">
                <span
                  class="rounded-[8px] px-0.5 [box-decoration-break:clone] transition-colors duration-200"
                  :class="playingKey === `${part.surah}:${ayah.n}` ? 'bg-[var(--accent-soft)]' : ''"
                  >{{ ayah.ar }}&nbsp;<span class="text-[0.76em] text-[var(--accent)]">{{
                    `﴿${toArabicDigits(ayah.n)}﴾`
                  }}</span></span
                >{{ ' ' }}
              </template>
            </p>
            <p
              v-if="lang !== 'ar'"
              class="text-xs leading-relaxed text-[var(--muted)]"
              :lang="lang"
            >
              <template v-for="ayah in part.ayahs" :key="ayah.n">
                <span class="tabular-nums">({{ ayah.n }})</span> {{ translationOf(ayah) }}
              </template>
            </p>
          </div>
        </template>

        <p dir="auto" class="text-sm leading-relaxed text-[var(--text)]">{{ virtueText(item) }}</p>
        <a
          v-if="item.url"
          :href="item.url"
          target="_blank"
          rel="noopener noreferrer"
          class="inline-flex min-h-[32px] items-center gap-1 text-xs font-medium text-[var(--accent)] hover:underline"
        >
          <span dir="auto">{{ sourceText(item) }}</span>
          <IconArrowSquareOut class="h-3.5 w-3.5 shrink-0" />
        </a>
        <p v-else dir="auto" class="text-xs text-[var(--muted)]">{{ sourceText(item) }}</p>

        <div class="flex flex-wrap items-center gap-2 border-t border-[var(--hairline)] pt-3">
          <template v-if="itemIsInline(item)">
            <Button size="sm" variant="secondary" @click="togglePlay(index, item)">
              <IconLoading
                v-if="playingIndex === index && buffering"
                class="h-4 w-4 animate-spin"
              />
              <IconPause v-else-if="playingIndex === index" class="h-4 w-4" />
              <IconPlay v-else class="h-4 w-4" />
              <span>{{ playingIndex === index ? t('recite.pause') : t('recite.play') }}</span>
            </Button>
            <Button
              v-if="(item.repeat ?? 1) > 1 && !doneList.includes(index)"
              size="sm"
              variant="secondary"
              @click="tapCount(index, item)"
            >
              <span>{{ t('recite.tapCount') }}</span>
              <span class="tabular-nums text-[var(--accent)]"
                >{{ counts[index] ?? 0 }}/{{ item.repeat }}</span
              >
            </Button>
          </template>
          <Button v-else size="sm" variant="secondary" @click="openReader(item)">
            <IconBookOpen class="h-4 w-4" />
            <span>{{ t('recite.openSurah') }}</span>
          </Button>

          <button
            type="button"
            class="press-row ms-auto inline-flex min-h-[44px] items-center gap-1.5 rounded-full px-3.5 text-sm font-semibold transition-colors"
            :class="
              doneList.includes(index)
                ? 'bg-[var(--accent)] text-white'
                : 'border border-[var(--hairline)] text-[var(--text)] hover:bg-[var(--surface-2)]'
            "
            :aria-pressed="doneList.includes(index)"
            @click="markDone(index, item)"
          >
            <IconCheck class="h-4 w-4" />
            <span>{{ t('recite.markDone') }}</span>
          </button>
        </div>
      </Card>

      <p class="px-1 text-center text-xs text-[var(--muted)]">{{ t('recite.authenticOnly') }}</p>
    </template>
  </div>
</template>
