<script setup lang="ts">
import { computed, nextTick, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute } from 'vue-router'
import { toast } from 'vue-sonner'
import IconBookmarkSimple from '~icons/ph/bookmark-simple'
import IconBookmarkSimpleFill from '~icons/ph/bookmark-simple-fill'
import IconCheckCircle from '~icons/ph/check-circle'
import IconPlay from '~icons/ph/play'
import IconPlus from '~icons/ph/plus'
import type { HifzPlanResponse } from '@shared/types'
import ListenPlayer from '@/components/quran/ListenPlayer.vue'
import MemorizePlayer from '@/components/quran/MemorizePlayer.vue'
import Badge from '@/components/ui/Badge.vue'
import Button from '@/components/ui/Button.vue'
import Card from '@/components/ui/Card.vue'
import Dialog from '@/components/ui/Dialog.vue'
import SegmentedTabs from '@/components/ui/SegmentedTabs.vue'
import Skeleton from '@/components/ui/Skeleton.vue'
import { apiRequest } from '@/lib/api'
import { ensureQuranFont } from '@/lib/fonts'
import { useReadingTracker } from '@/lib/quranSync'
import {
  getLastReadPosition,
  loadQuranIndex,
  loadSurahText,
  loadSurahWords,
  setLastReadPosition,
  type QuranAyahItem,
  type QuranSurahMeta,
} from '@/lib/quranContent'
import { useSessionStore } from '@/stores/session'

const { t } = useI18n()
const route = useRoute()
const session = useSessionStore()

const surahNum = computed(() => Math.max(1, Math.min(114, Number(route.params.surah) || 1)))
const targetAyah = computed(() => {
  const n = Number(route.query.ayah)
  return Number.isInteger(n) && n >= 1 ? n : null
})

const loading = ref(true)
const error = ref(false)
const basmalaText = ref('')
const meta = ref<QuranSurahMeta | null>(null)
const ayahs = ref<QuranAyahItem[]>([])
const wordsByAyah = ref<Array<Array<[string, string]>>>([])
const bookmarkedAyah = ref<number | null>(null)

const wordModalAyah = ref<number | null>(null)
const selectedWordIdx = ref<number | null>(null)
const mode = ref<'read' | 'listen' | 'memorize'>('read')
useReadingTracker(
  surahNum,
  computed(() => (loading.value ? null : `${surahNum.value}:${mode.value}`)),
)
const playingAyah = ref<number | null>(null)
const jumpAyah = ref<number | null>(null)
const inHifzPlan = ref(false)
const togglingPlan = ref(false)

async function loadHifzMembership(): Promise<void> {
  if (!session.isAuthenticated || !session.online) return
  try {
    const plan = await apiRequest<HifzPlanResponse>('/hifz')
    inHifzPlan.value = plan.items.some((i) => i.surah === surahNum.value)
  } catch {
    inHifzPlan.value = false
  }
}

async function toggleHifzPlan(): Promise<void> {
  if (togglingPlan.value || !meta.value) return
  togglingPlan.value = true
  try {
    if (inHifzPlan.value) {
      await apiRequest(`/hifz/${meta.value.n}`, { method: 'DELETE' })
      inHifzPlan.value = false
    } else {
      await apiRequest(`/hifz/${meta.value.n}`, { method: 'POST' })
      inHifzPlan.value = true
    }
  } catch {
    toast.error(t('quran.loadError'))
  } finally {
    togglingPlan.value = false
  }
}

function onActiveAyahChange(ayah: number | null): void {
  playingAyah.value = ayah
  if (ayah) {
    void scrollToAyah(ayah)
  }
}

function playFromAyah(ayahNum: number): void {
  mode.value = 'listen'
  jumpAyah.value = null
  void nextTick(() => {
    jumpAyah.value = ayahNum
  })
}

const showTranslation = computed(() => session.user?.lang !== 'ar')

function translationFor(ayah: QuranAyahItem): string {
  return session.user?.lang === 'am' ? ayah.am : ayah.en
}

function splitArabicTokens(text: string): string[] {
  return text.split(' ').filter((w) => w.length > 0)
}

function toArabicDigits(num: number): string {
  return String(num).replace(/\d/g, (d) => '٠١٢٣٤٥٦٧٨٩'[Number(d)] ?? d)
}

const activeAyahItem = computed(() =>
  playingAyah.value ? (ayahs.value.find((a) => a.n === playingAyah.value) ?? null) : null,
)

function openWordModal(ayahNum: number, wordIdx: number): void {
  const ayahWords = wordsByAyah.value[ayahNum - 1]
  if (!ayahWords || ayahWords.length === 0) return
  wordModalAyah.value = ayahNum
  selectedWordIdx.value = Math.min(wordIdx, ayahWords.length - 1)
}

function saveBookmark(ayahNum: number): void {
  if (!meta.value) return
  bookmarkedAyah.value = ayahNum
  setLastReadPosition({
    surah: meta.value.n,
    ayah: ayahNum,
    name: meta.value.name,
    nameAr: meta.value.nameAr,
  })
  toast.success(t('quran.bookmarkSaved'))
}

async function scrollToAyah(ayahNum: number): Promise<void> {
  await nextTick()
  const el = document.getElementById(`ayah-${ayahNum}`)
  el?.scrollIntoView({ behavior: 'smooth', block: 'center' })
}

async function loadAll(): Promise<void> {
  loading.value = true
  error.value = false
  try {
    const version = session.contentVersion
    const [, idx, surahData, wordsData] = await Promise.all([
      ensureQuranFont(),
      loadQuranIndex(version),
      loadSurahText(surahNum.value, version),
      loadSurahWords(surahNum.value, version),
    ])
    basmalaText.value = idx.basmala
    meta.value = idx.surahs.find((s) => s.n === surahNum.value) ?? null
    ayahs.value = surahData.ayahs
    wordsByAyah.value = wordsData.ayahs

    const last = getLastReadPosition()
    bookmarkedAyah.value = last?.surah === surahNum.value ? last.ayah : null

    // Persist visiting this surah if user hasn't bookmarked yet
    if (meta.value && !last) {
      setLastReadPosition({
        surah: meta.value.n,
        ayah: targetAyah.value ?? 1,
        name: meta.value.name,
        nameAr: meta.value.nameAr,
      })
      bookmarkedAyah.value = targetAyah.value ?? 1
    }
    void loadHifzMembership()
  } catch {
    error.value = true
  } finally {
    loading.value = false
    if (targetAyah.value) {
      void scrollToAyah(targetAyah.value)
    }
  }
}

onMounted(() => {
  void loadAll()
})

watch(surahNum, () => {
  void loadAll()
})

const modalWords = computed(() => {
  if (!wordModalAyah.value) return []
  return wordsByAyah.value[wordModalAyah.value - 1] ?? []
})

const modalTokens = computed(() => {
  if (!wordModalAyah.value) return []
  const ayah = ayahs.value.find((a) => a.n === wordModalAyah.value)
  return ayah ? splitArabicTokens(ayah.ar) : []
})
</script>

<template>
  <div class="space-y-4">
    <div v-if="loading" class="space-y-3">
      <Skeleton class="h-24 w-full rounded-[20px]" />
      <Skeleton v-for="i in 4" :key="i" class="h-32 w-full rounded-[20px]" />
    </div>

    <Card v-else-if="error" class="space-y-3">
      <p class="text-sm text-[var(--muted)]">{{ t('quran.loadError') }}</p>
      <Button size="sm" @click="loadAll">{{ t('app.retry') }}</Button>
    </Card>

    <template v-else-if="meta">
      <!-- Surah header -->
      <Card class="lattice-bg border-none bg-[var(--night)] text-white text-center space-y-2 py-5">
        <p lang="ar" dir="rtl" class="font-quran text-2xl">{{ meta.nameAr }}</p>
        <p class="text-base font-bold">{{ meta.n }}. {{ meta.name }}</p>
        <p class="text-xs text-emerald-100/80">
          {{ meta.meaning }} · {{ t('quran.ayahCount', meta.ayahs) }}
        </p>
        <p v-if="meta.basmala" lang="ar" dir="rtl" class="font-quran pt-2 text-xl text-emerald-100">
          {{ basmalaText }}
        </p>
        <div v-if="session.isAuthenticated" class="pt-2">
          <button
            type="button"
            :aria-pressed="inHifzPlan"
            :disabled="togglingPlan"
            class="inline-flex min-h-[44px] min-w-[188px] items-center justify-center gap-1.5 rounded-full border border-white/25 bg-white/15 px-4 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-white/25 disabled:opacity-60"
            @click="toggleHifzPlan"
          >
            <IconCheckCircle v-if="inHifzPlan" class="h-4 w-4" />
            <IconPlus v-else class="h-4 w-4" />
            <span>{{ inHifzPlan ? t('quran.inPlan') : t('quran.addToPlan') }}</span>
          </button>
        </div>
      </Card>

      <!-- Mode tabs: Read / Listen / Memorize -->
      <SegmentedTabs
        :model-value="mode"
        :options="[
          { value: 'read', label: t('quran.readMode') },
          { value: 'listen', label: t('quran.listenMode') },
          { value: 'memorize', label: t('quran.memorizeMode') },
        ]"
        @update:model-value="(val) => (mode = val as 'read' | 'listen' | 'memorize')"
      />

      <ListenPlayer
        v-if="mode === 'listen'"
        :surah="meta.n"
        :surah-name="session.user?.lang === 'ar' ? meta.nameAr : meta.name"
        :jump-to-ayah="jumpAyah"
        @active-ayah="onActiveAyahChange"
      />

      <MemorizePlayer
        v-else-if="mode === 'memorize'"
        :surah-name="session.user?.lang === 'ar' ? meta.nameAr : meta.name"
        :ayahs="ayahs"
        @active-ayah="onActiveAyahChange"
      />

      <!-- Current playing ayah translation caption in printed Listen mode -->
      <Card
        v-if="mode === 'listen' && showTranslation && activeAyahItem"
        class="taz-pop space-y-1 border-[var(--accent)]/35 bg-[var(--accent)]/6"
        padding="sm"
      >
        <div class="flex items-center gap-2">
          <Badge tone="accent">
            <span dir="ltr">{{ activeAyahItem.n }}</span>
          </Badge>
        </div>
        <p class="text-sm leading-relaxed text-[var(--text)]">
          {{ translationFor(activeAyahItem) }}
        </p>
      </Card>

      <!-- Printed Mushaf view for Listen mode -->
      <Card
        v-if="mode === 'listen'"
        padding="none"
        class="border-[var(--gold)]/35 bg-[var(--sand)]/50 p-2.5 dark:bg-[var(--surface)] sm:p-4"
      >
        <div
          class="rounded-[16px] border border-[var(--gold)]/30 bg-[var(--surface)]/90 px-4 py-5 dark:bg-[var(--surface-2)]/80 sm:px-6 sm:py-6"
        >
          <div class="mb-4 border-b border-[var(--gold)]/25 pb-3 text-center">
            <p lang="ar" dir="rtl" class="font-quran text-2xl leading-snug text-[var(--text)]">
              {{ meta.nameAr }}
            </p>
            <p
              v-if="meta.basmala"
              lang="ar"
              dir="rtl"
              class="font-quran mt-1 text-lg leading-relaxed text-[var(--muted)]"
            >
              {{ basmalaText }}
            </p>
          </div>

          <p
            lang="ar"
            dir="rtl"
            class="font-quran text-[24px] leading-[2.05] text-[var(--text)] select-text sm:text-[26px]"
            :class="ayahs.length <= 15 ? 'text-center' : 'text-right'"
          >
            <template v-for="ayah in ayahs" :key="ayah.n">
              <span
                :id="`ayah-${ayah.n}`"
                class="inline rounded-[10px] px-1 py-0.5 [box-decoration-break:clone] transition-colors duration-200"
                :class="
                  playingAyah === ayah.n
                    ? 'bg-[var(--accent-soft)] ring-1 ring-[var(--accent)]/35'
                    : ''
                "
              >
                <template v-for="(token, wi) in splitArabicTokens(ayah.ar)" :key="wi">
                  <button
                    type="button"
                    class="inline rounded-[6px] px-0.5 py-0 font-normal transition-colors hover:bg-[var(--accent)]/12"
                    @click="openWordModal(ayah.n, wi)"
                  >
                    {{ token }}</button>{{ ' ' }}
                </template>
                <button
                  type="button"
                  :aria-label="`${t('quran.play')} ${ayah.n}`"
                  class="mx-0.5 inline-block rounded-full px-1 py-1 align-baseline text-[0.76em] leading-none text-[var(--accent)] transition-colors hover:bg-[var(--accent)]/12"
                  @click="playFromAyah(ayah.n)"
                >
                  {{ `﴿${toArabicDigits(ayah.n)}﴾` }}
                </button> </span
              >{{ ' ' }}
            </template>
          </p>
        </div>
      </Card>

      <!-- Ayah-by-ayah cards (Read & Memorize modes) -->
      <div v-else class="space-y-3">
        <Card
          v-for="ayah in ayahs"
          :id="`ayah-${ayah.n}`"
          :key="ayah.n"
          :class="
            playingAyah === ayah.n
              ? 'space-y-3 border-[var(--accent)] bg-[var(--accent)]/8'
              : 'space-y-3'
          "
        >
          <div class="flex items-center justify-between gap-2">
            <Badge :tone="playingAyah === ayah.n ? 'accent' : 'neutral'">
              <span dir="ltr">{{ ayah.n }}</span>
            </Badge>
            <div class="flex items-center gap-1">
              <button
                type="button"
                :aria-label="t('quran.play')"
                class="inline-flex h-11 w-11 items-center justify-center rounded-full text-[var(--muted)] hover:bg-[var(--accent-soft)] hover:text-[var(--accent)]"
                @click="playFromAyah(ayah.n)"
              >
                <IconPlay class="h-4.5 w-4.5" />
              </button>
              <button
                type="button"
                :aria-label="t('quran.savePosition')"
                class="inline-flex h-11 w-11 items-center justify-center rounded-full text-[var(--accent)] hover:bg-[var(--accent-soft)]"
                @click="saveBookmark(ayah.n)"
              >
                <IconBookmarkSimpleFill v-if="bookmarkedAyah === ayah.n" class="h-4.5 w-4.5" />
                <IconBookmarkSimple v-else class="h-4.5 w-4.5" />
              </button>
            </div>
          </div>

          <p
            lang="ar"
            dir="rtl"
            class="font-quran min-h-[68px] text-[25px] leading-[2.05] text-[var(--text)] select-text sm:text-[26px]"
          >
            <template v-for="(token, wi) in splitArabicTokens(ayah.ar)" :key="wi">
              <button
                type="button"
                class="inline rounded-[6px] px-0.5 py-0 font-normal transition-colors hover:bg-[var(--accent)]/12"
                @click="openWordModal(ayah.n, wi)"
              >
                {{ token }}</button>{{ ' ' }}
            </template>
          </p>

          <p v-if="showTranslation" class="text-sm leading-relaxed text-[var(--muted)]">
            {{ translationFor(ayah) }}
          </p>
        </Card>
      </div>
    </template>

    <!-- Word by word modal -->
    <Dialog
      :open="wordModalAyah !== null"
      sheet
      :title="wordModalAyah ? t('quran.wordByWordTitle', { n: wordModalAyah }) : ''"
      @update:open="(val) => !val && (wordModalAyah = null)"
    >
      <div
        v-if="wordModalAyah !== null"
        class="mt-3 max-h-[60dvh] space-y-2 overflow-y-auto overscroll-contain"
      >
        <div
          v-for="([translit, gloss], idx) in modalWords"
          :key="idx"
          class="flex items-center justify-between gap-3 rounded-[12px] border px-3 py-2"
          :class="
            selectedWordIdx === idx
              ? 'border-[var(--accent)] bg-[var(--accent)]/10'
              : 'border-[var(--hairline)] bg-[var(--bg)]'
          "
        >
          <div class="min-w-0">
            <p class="text-xs font-semibold text-[var(--muted)]">{{ translit }}</p>
            <p class="text-sm font-medium text-[var(--text)]">{{ gloss }}</p>
          </div>
          <span
            v-if="modalTokens[idx]"
            lang="ar"
            dir="rtl"
            class="font-quran text-xl text-[var(--text)]"
          >
            {{ modalTokens[idx] }}
          </span>
        </div>
      </div>
    </Dialog>
  </div>
</template>
