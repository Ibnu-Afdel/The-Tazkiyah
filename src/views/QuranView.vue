<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute, useRouter } from 'vue-router'
import { toast } from 'vue-sonner'
import IconBookOpen from '~icons/ph/book-open'
import IconCaretRight from '~icons/ph/caret-right'
import IconMagnifyingGlass from '~icons/ph/magnifying-glass'
import IconTrash from '~icons/ph/trash'
import type { HifzGrade, HifzPlanResponse } from '@shared/types'
import Badge from '@/components/ui/Badge.vue'
import Button from '@/components/ui/Button.vue'
import Card from '@/components/ui/Card.vue'
import Skeleton from '@/components/ui/Skeleton.vue'
import { apiRequest } from '@/lib/api'
import {
  getLastReadPosition,
  loadQuranIndex,
  type LastReadPosition,
  type QuranSurahMeta,
} from '@/lib/quranContent'
import { useSessionStore } from '@/stores/session'

const { t } = useI18n()
const route = useRoute()
const router = useRouter()
const session = useSessionStore()

const activeTab = ref<'surahs' | 'plan'>(route.query.tab === 'plan' ? 'plan' : 'surahs')
const loading = ref(true)
const error = ref(false)
const surahs = ref<QuranSurahMeta[]>([])
const query = ref('')
const order = ref<'juz_amma' | 'canonical'>('juz_amma')
const lastRead = ref<LastReadPosition | null>(getLastReadPosition())

const hifzLoading = ref(false)
const hifzPlan = ref<HifzPlanResponse | null>(null)
const reviewingSurah = ref<number | null>(null)

const GRADES: HifzGrade[] = ['again', 'hard', 'good', 'easy']

async function fetchIndex(): Promise<void> {
  loading.value = true
  error.value = false
  try {
    const idx = await loadQuranIndex(session.contentVersion)
    surahs.value = idx.surahs
  } catch {
    error.value = true
  } finally {
    loading.value = false
  }
}

async function fetchHifz(): Promise<void> {
  if (!session.isAuthenticated || !session.online) return
  hifzLoading.value = true
  try {
    hifzPlan.value = await apiRequest<HifzPlanResponse>('/hifz')
  } catch {
    // Non-critical if offline
  } finally {
    hifzLoading.value = false
  }
}

function setTab(next: 'surahs' | 'plan'): void {
  activeTab.value = next
  void router.replace({ query: next === 'plan' ? { tab: 'plan' } : {} })
  if (next === 'plan' && !hifzPlan.value) {
    void fetchHifz()
  }
}

watch(
  () => route.query.tab,
  (val) => {
    const target = val === 'plan' ? 'plan' : 'surahs'
    activeTab.value = target
    if (target === 'plan' && !hifzPlan.value) {
      void fetchHifz()
    }
  },
)

onMounted(() => {
  lastRead.value = getLastReadPosition()
  void fetchIndex()
  if (activeTab.value === 'plan') {
    void fetchHifz()
  }
})

const surahMap = computed(() => {
  const m = new Map<number, QuranSurahMeta>()
  for (const s of surahs.value) m.set(s.n, s)
  return m
})

async function gradeSurah(surah: number, grade: HifzGrade): Promise<void> {
  reviewingSurah.value = surah
  try {
    await apiRequest(`/hifz/${surah}/review`, {
      method: 'POST',
      body: JSON.stringify({ grade }),
    })
    await fetchHifz()
  } catch {
    toast.error(t('quran.loadError'))
  } finally {
    reviewingSurah.value = null
  }
}

async function removeFromPlan(surah: number): Promise<void> {
  reviewingSurah.value = surah
  try {
    await apiRequest(`/hifz/${surah}`, { method: 'DELETE' })
    await fetchHifz()
  } catch {
    toast.error(t('quran.loadError'))
  } finally {
    reviewingSurah.value = null
  }
}

const orderedSurahs = computed(() => {
  const base =
    order.value === 'juz_amma' ? surahs.value : [...surahs.value].sort((a, b) => a.n - b.n)

  const q = query.value.trim().toLowerCase()
  if (!q) return base
  return base.filter(
    (s) =>
      String(s.n) === q ||
      s.name.toLowerCase().includes(q) ||
      s.meaning.toLowerCase().includes(q) ||
      s.nameAr.includes(query.value.trim()),
  )
})

function openSurah(n: number, ayah?: number): void {
  const path = ayah ? `/quran/${n}?ayah=${ayah}` : `/quran/${n}`
  void router.push(path)
}
</script>

<template>
  <div class="space-y-4">
    <div class="flex items-center justify-between gap-2">
      <h1 class="text-[22px] font-bold">{{ t('quran.title') }}</h1>
      <Badge v-if="hifzPlan && hifzPlan.dueCount > 0" tone="accent">
        {{ t('quran.dueCount', hifzPlan.dueCount) }}
      </Badge>
    </div>

    <!-- Segmented tabs: Surahs | Plan -->
    <div
      class="grid grid-cols-2 gap-1.5 rounded-[14px] border border-[var(--hairline)] bg-[var(--surface)] p-1"
    >
      <button
        type="button"
        class="min-h-[40px] rounded-[10px] text-sm font-semibold transition-colors"
        :class="activeTab === 'surahs' ? 'bg-[var(--accent)] text-white' : 'text-[var(--muted)]'"
        @click="setTab('surahs')"
      >
        {{ t('quran.surahsTab') }}
      </button>
      <button
        type="button"
        class="min-h-[40px] rounded-[10px] text-sm font-semibold transition-colors"
        :class="activeTab === 'plan' ? 'bg-[var(--accent)] text-white' : 'text-[var(--muted)]'"
        @click="setTab('plan')"
      >
        {{ t('quran.planTab') }}
      </button>
    </div>

    <template v-if="activeTab === 'surahs'">
      <!-- Continue reading -->
      <button
        v-if="lastRead"
        type="button"
        class="block w-full text-start"
        @click="openSurah(lastRead.surah, lastRead.ayah)"
      >
        <Card
          class="flex items-center justify-between gap-3 border-[var(--accent)]/35 bg-[var(--accent)]/8"
        >
          <div class="flex min-w-0 items-center gap-3">
            <span
              class="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-[12px] bg-[var(--accent)] text-white"
            >
              <IconBookOpen class="h-5 w-5" />
            </span>
            <div class="min-w-0">
              <p class="text-xs font-semibold uppercase tracking-wide text-[var(--accent)]">
                {{ t('quran.continueReading') }}
              </p>
              <p class="truncate text-sm font-bold text-[var(--text)]">
                {{
                  t('quran.continueSubtitle', {
                    surah: session.user?.lang === 'ar' ? lastRead.nameAr : lastRead.name,
                    ayah: lastRead.ayah,
                  })
                }}
              </p>
            </div>
          </div>
          <IconCaretRight class="h-4 w-4 shrink-0 text-[var(--accent)] rtl:rotate-180" />
        </Card>
      </button>

      <!-- Search + Order -->
      <div class="space-y-2.5">
        <div class="relative">
          <IconMagnifyingGlass
            class="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--muted)]"
          />
          <input
            v-model="query"
            type="search"
            :placeholder="t('quran.searchPlaceholder')"
            class="min-h-[44px] w-full rounded-[14px] border border-[var(--hairline)] bg-[var(--surface)] ps-9 pe-3 text-base text-[var(--text)]"
          />
        </div>

        <div class="flex gap-2">
          <button
            type="button"
            class="min-h-[36px] rounded-full border px-3 text-xs font-semibold transition-colors"
            :class="
              order === 'juz_amma'
                ? 'border-[var(--accent)] bg-[var(--accent)]/12 text-[var(--accent)]'
                : 'border-[var(--hairline)] bg-[var(--surface)] text-[var(--text)]'
            "
            @click="order = 'juz_amma'"
          >
            {{ t('quran.orderJuzAmma') }}
          </button>
          <button
            type="button"
            class="min-h-[36px] rounded-full border px-3 text-xs font-semibold transition-colors"
            :class="
              order === 'canonical'
                ? 'border-[var(--accent)] bg-[var(--accent)]/12 text-[var(--accent)]'
                : 'border-[var(--hairline)] bg-[var(--surface)] text-[var(--text)]'
            "
            @click="order = 'canonical'"
          >
            {{ t('quran.orderCanonical') }}
          </button>
        </div>
      </div>

      <div v-if="loading" class="space-y-2.5">
        <Skeleton v-for="i in 5" :key="i" class="h-18 w-full rounded-[16px]" />
      </div>

      <Card v-else-if="error">
        <p class="text-sm text-[var(--muted)]">{{ t('quran.loadError') }}</p>
      </Card>

      <div v-else class="space-y-2">
        <button
          v-for="s in orderedSurahs"
          :key="s.n"
          type="button"
          class="flex min-h-[64px] w-full items-center justify-between gap-3 rounded-[16px] border border-[var(--hairline)] bg-[var(--surface)] px-4 py-3 text-start transition-colors hover:border-[var(--accent)]/40"
          @click="openSurah(s.n)"
        >
          <div class="flex min-w-0 items-center gap-3">
            <span
              class="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] bg-[var(--bg)] text-xs font-bold tabular-nums text-[var(--muted)]"
            >
              {{ s.n }}
            </span>
            <div class="min-w-0">
              <p class="truncate text-base font-bold text-[var(--text)]">{{ s.name }}</p>
              <p class="truncate text-xs text-[var(--muted)]">
                {{ s.meaning }} · {{ t('quran.ayahCount', s.ayahs) }}
              </p>
            </div>
          </div>
          <div class="shrink-0 text-end">
            <p lang="ar" dir="rtl" class="text-base font-semibold text-[var(--text)]">
              {{ s.nameAr }}
            </p>
            <Badge v-if="lastRead?.surah === s.n" tone="accent" class="mt-0.5">
              {{ t('quran.ayahNumber', { n: lastRead.ayah }) }}
            </Badge>
          </div>
        </button>
      </div>
    </template>

    <!-- Plan tab -->
    <div v-else class="space-y-3">
      <div v-if="hifzLoading" class="space-y-2.5">
        <Skeleton v-for="i in 3" :key="i" class="h-28 w-full rounded-[16px]" />
      </div>

      <Card v-else-if="!hifzPlan || hifzPlan.items.length === 0" class="py-6 text-center">
        <p class="text-sm text-[var(--muted)]">{{ t('quran.planEmpty') }}</p>
      </Card>

      <Card v-for="item in hifzPlan.items" v-else :key="item.surah" class="space-y-3">
        <div class="flex items-start justify-between gap-3">
          <button type="button" class="min-w-0 flex-1 text-start" @click="openSurah(item.surah)">
            <div class="flex items-center gap-2">
              <span class="text-sm font-bold text-[var(--text)]">
                {{ item.surah }}. {{ surahMap.get(item.surah)?.name ?? '' }}
              </span>
              <span
                v-if="surahMap.get(item.surah)?.nameAr"
                lang="ar"
                dir="rtl"
                class="font-quran text-base text-[var(--text)]"
              >
                {{ surahMap.get(item.surah)?.nameAr }}
              </span>
            </div>
            <div class="mt-1">
              <Badge :tone="item.dueDate <= hifzPlan.today ? 'accent' : 'neutral'">
                {{
                  item.dueDate <= hifzPlan.today
                    ? t('quran.dueNow')
                    : t('quran.nextDue', { date: item.dueDate })
                }}
              </Badge>
            </div>
          </button>

          <button
            type="button"
            :aria-label="t('quran.removeFromPlan')"
            :disabled="reviewingSurah === item.surah"
            class="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-[var(--muted)] hover:bg-[var(--bg)]"
            @click="removeFromPlan(item.surah)"
          >
            <IconTrash class="h-4 w-4" />
          </button>
        </div>

        <div class="grid grid-cols-4 gap-1.5">
          <Button
            v-for="g in GRADES"
            :key="g"
            size="sm"
            variant="secondary"
            :disabled="reviewingSurah === item.surah"
            @click="gradeSurah(item.surah, g)"
          >
            {{ t(`quran.reviewGrades.${g}`) }}
          </Button>
        </div>
      </Card>
    </div>
  </div>
</template>
