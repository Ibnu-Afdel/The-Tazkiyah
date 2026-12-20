<script setup lang="ts">
// Tilawa test bench (D-030): does on-device recitation checking work on real phones?
// Not linked from any screen. Nothing here is saved or sent; the tester copies a report.
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import type { CheckerEvent } from '@tilawa/core'
import { toast } from 'vue-sonner'
import IconMic from '~icons/ph/microphone-fill'
import IconStop from '~icons/ph/stop-fill'
import Badge from '@/components/ui/Badge.vue'
import Button from '@/components/ui/Button.vue'
import Card from '@/components/ui/Card.vue'
import Progress from '@/components/ui/Progress.vue'
import SegmentedTabs from '@/components/ui/SegmentedTabs.vue'
import Switch from '@/components/ui/Switch.vue'
import { ensureQuranFont } from '@/lib/fonts'
import { loadQuranIndex, loadSurahText, type QuranSurahMeta } from '@/lib/quranContent'
import { useTilawaLab, type LabStart } from '@/lib/tilawaLab'
import { useSessionStore } from '@/stores/session'

const { t } = useI18n()
const session = useSessionStore()
const lab = useTilawaLab()

const surahs = ref<QuranSurahMeta[]>([])
const surahNumber = ref(1)
const fromAyah = ref(1)
const toAyah = ref(7)
const mode = ref<'memorize' | 'free'>('memorize')
const tier = ref<LabStart['tier']>('lite')
const pronunciation = ref(false)
const ayahs = ref<{ n: number; words: string[] }[]>([])

const surah = computed(() => surahs.value.find((s) => s.n === surahNumber.value) ?? null)
const busy = computed(() => ['loading', 'listening', 'stopping'].includes(lab.phase.value))

function options(): LabStart {
  const last = surah.value?.ayahs ?? 1
  const from = Math.min(Math.max(1, Math.floor(fromAyah.value) || 1), last)
  const to = Math.min(Math.max(from, Math.floor(toAyah.value) || from), last)
  return {
    passage: { surah: surahNumber.value, fromAyah: from, toAyah: to },
    memorize: mode.value === 'memorize',
    pronunciation: pronunciation.value,
    tier: tier.value,
  }
}

async function loadText(): Promise<void> {
  const { passage } = options()
  const text = await loadSurahText(passage.surah, session.contentVersion)
  ayahs.value = text.ayahs
    .filter((a) => a.n >= passage.fromAyah && a.n <= passage.toAyah)
    .map((a) => ({ n: a.n, words: a.ar.split(/\s+/).filter(Boolean) }))
}

watch(surahNumber, () => {
  fromAyah.value = 1
  toAyah.value = Math.min(surah.value?.ayahs ?? 1, 7)
})
watch([surahNumber, fromAyah, toAyah], () => void loadText())

const mistakeAt = computed(() => {
  const map = new Map<string, string>()
  for (const m of lab.mistakes.value) map.set(`${m.location.ayah}:${m.location.word}`, m.errorClass)
  return map
})

function wordState(ayah: number, index: number): 'current' | 'mistake' | null {
  if (mistakeAt.value.has(`${ayah}:${index + 1}`)) return 'mistake'
  const c = lab.current.value
  if (c && c.surah === surahNumber.value && c.ayah === ayah && c.word === index + 1)
    return 'current'
  return null
}

/** Where Tilawa is, and whether that word exists in our text (word numbering can differ). */
const positionText = computed(() => {
  const c = lab.current.value
  if (!c) return '—'
  const words = ayahs.value.find((a) => a.n === c.ayah)?.words.length
  const fits = c.surah !== surahNumber.value || words === undefined || c.word <= words
  return `${c.surah}:${c.ayah}:${c.word}${fits ? '' : ` ⚠ ${t('tilawaLab.wordMismatch', { count: words })}`}`
})

const level = computed(() => Math.max(0, Math.min(100, ((lab.levelDb.value + 70) / 60) * 100)))
const secondsText = computed(() => `${Math.floor(lab.elapsedMs.value / 1000)} s`)
const lagText = computed(() => `${Math.round(lab.maxLagMs.value)} ms`)
const verifierText = computed(() => {
  const loaded = lab.verifierLoaded.value
  if (loaded === null) return '—'
  return loaded ? t('tilawaLab.verifierOn') : t('tilawaLab.verifierOff')
})
const unsureAt = (m: CheckerEvent): string =>
  `${m.location.surah}:${m.location.ayah}:${m.location.word} · ${Math.round(m.confidence * 100)}%`
const ayahMark = (n: number): string => ` ﴿${n.toLocaleString('ar-EG')}﴾ `

function start(): void {
  // No await before start(): the microphone must open inside the tap.
  void lab.start(options())
}

async function copyReport(): Promise<void> {
  try {
    await navigator.clipboard.writeText(lab.report(options()))
    toast.success(t('tilawaLab.copied'))
  } catch {
    toast.error(t('tilawaLab.error.failed'))
  }
}

onMounted(async () => {
  lab.preload()
  const [index] = await Promise.all([loadQuranIndex(session.contentVersion), ensureQuranFont()])
  surahs.value = index.surahs
  await loadText()
})

onUnmounted(() => lab.dispose())
</script>

<template>
  <div class="space-y-4">
    <div class="flex items-start justify-between gap-3">
      <p class="text-sm text-[var(--muted)]">
        {{ t('tilawaLab.intro') }}
      </p>
      <Badge tone="accent" class="shrink-0">{{ t('tilawaLab.badge') }}</Badge>
    </div>

    <!-- What to recite -->
    <Card class="space-y-3">
      <label class="block space-y-1 text-xs font-semibold text-[var(--muted)]">
        {{ t('tilawaLab.surah') }}
        <select
          v-model.number="surahNumber"
          :disabled="busy"
          class="h-11 w-full rounded-[12px] border border-[var(--hairline)] bg-transparent px-3 text-base font-semibold text-[var(--text)]"
        >
          <option v-for="s in surahs" :key="s.n" :value="s.n">
            {{ s.n }}. {{ s.name }} · {{ s.nameAr }}
          </option>
        </select>
      </label>
      <div class="grid grid-cols-2 gap-2">
        <label class="space-y-1 text-xs font-semibold text-[var(--muted)]">
          {{ t('tilawaLab.fromAyah') }}
          <input
            v-model.number="fromAyah"
            type="number"
            inputmode="numeric"
            min="1"
            :max="surah?.ayahs"
            :disabled="busy"
            class="h-11 w-full rounded-[12px] border border-[var(--hairline)] bg-transparent px-3 text-base font-semibold text-[var(--text)] tabular-nums"
          />
        </label>
        <label class="space-y-1 text-xs font-semibold text-[var(--muted)]">
          {{ t('tilawaLab.toAyah') }}
          <input
            v-model.number="toAyah"
            type="number"
            inputmode="numeric"
            min="1"
            :max="surah?.ayahs"
            :disabled="busy"
            class="h-11 w-full rounded-[12px] border border-[var(--hairline)] bg-transparent px-3 text-base font-semibold text-[var(--text)] tabular-nums"
          />
        </label>
      </div>
      <SegmentedTabs
        v-model="mode"
        :aria-label="t('tilawaLab.mode')"
        :options="[
          { value: 'memorize', label: t('tilawaLab.modeMemorize') },
          { value: 'free', label: t('tilawaLab.modeFree') },
        ]"
      />
      <SegmentedTabs
        v-model="tier"
        :aria-label="t('tilawaLab.tier')"
        :options="[
          { value: 'lite', label: t('tilawaLab.tierLite') },
          { value: 'full', label: t('tilawaLab.tierFull') },
          { value: 'auto', label: t('tilawaLab.tierAuto') },
        ]"
      />
      <div class="flex items-center justify-between gap-3">
        <span class="text-sm font-semibold">{{ t('tilawaLab.pronunciation') }}</span>
        <Switch v-model="pronunciation" :label="t('tilawaLab.pronunciation')" :disabled="busy" />
      </div>
      <p v-if="pronunciation" class="text-xs text-[var(--muted)]">
        {{ t('tilawaLab.pronunciationHint') }}
      </p>
    </Card>

    <!-- Start, loading, listening -->
    <Card class="space-y-3">
      <div v-if="lab.phase.value === 'loading'" class="space-y-2">
        <p class="text-sm font-semibold">
          {{ t(`tilawaLab.stage.${lab.stage.value}`) }} ·
          {{ Math.round(lab.fraction.value * 100) }}%
        </p>
        <Progress
          :value="Math.round(lab.fraction.value * 100)"
          :label="t(`tilawaLab.stage.${lab.stage.value}`)"
        />
        <p class="text-xs text-[var(--muted)]">{{ t('tilawaLab.downloadNote') }}</p>
      </div>

      <div
        v-else-if="lab.phase.value === 'listening' || lab.phase.value === 'stopping'"
        class="space-y-2"
      >
        <div class="flex items-center justify-between text-sm font-semibold">
          <span>{{ t(`tilawaLab.tracker.${lab.tracker.value}`) }}</span>
          <span class="tabular-nums">{{ secondsText }}</span>
        </div>
        <p class="text-xs text-[var(--muted)] tabular-nums">
          {{
            t('tilawaLab.heard', {
              heard: Math.floor(lab.heardMs.value / 1000),
              done: Math.floor(lab.processedMs.value / 1000),
            })
          }}
        </p>
        <div
          class="h-2 overflow-hidden rounded-full bg-[var(--hairline)]"
          role="meter"
          :aria-label="t('tilawaLab.level')"
          :aria-valuenow="Math.round(level)"
          aria-valuemin="0"
          aria-valuemax="100"
        >
          <div
            class="h-full rounded-full bg-[var(--accent)] transition-[width] duration-100"
            :style="{ width: `${level}%` }"
          />
        </div>
      </div>

      <p
        v-if="lab.phase.value === 'error'"
        class="text-sm font-semibold text-[var(--danger)]"
        role="alert"
      >
        {{ t(`tilawaLab.error.${lab.error.value}`) }}
      </p>

      <Button
        v-if="lab.phase.value === 'listening' || lab.phase.value === 'stopping'"
        size="lg"
        variant="secondary"
        class="w-full"
        :disabled="lab.phase.value === 'stopping'"
        data-testid="tilawa-stop"
        @click="lab.stop()"
      >
        <IconStop class="h-4 w-4" />
        {{ t('tilawaLab.stop') }}
      </Button>
      <Button
        v-else
        size="lg"
        class="w-full"
        :disabled="lab.phase.value === 'loading' || !surah"
        data-testid="tilawa-start"
        @click="start"
      >
        <IconMic class="h-4 w-4" />
        {{ lab.phase.value === 'done' ? t('tilawaLab.again') : t('tilawaLab.start') }}
      </Button>
    </Card>

    <!-- The passage, with the word Tilawa is on and the mistakes it marked -->
    <Card v-if="ayahs.length > 0">
      <p dir="rtl" lang="ar" class="font-quran text-2xl leading-[2.2] text-[var(--text)]">
        <template v-for="a in ayahs" :key="a.n">
          <span
            v-for="(w, i) in a.words"
            :key="i"
            class="rounded-[6px] px-0.5"
            :class="{
              'bg-[var(--accent-soft)] text-[var(--accent)]': wordState(a.n, i) === 'current',
              'bg-[var(--danger)]/15 text-[var(--danger)]': wordState(a.n, i) === 'mistake',
            }"
            >{{ `${w} ` }}</span
          >
          <span class="text-[var(--muted)]">{{ ayahMark(a.n) }}</span>
        </template>
      </p>
    </Card>

    <!-- Mistakes and numbers -->
    <Card v-if="lab.phase.value !== 'idle'" class="space-y-3">
      <h2 class="text-sm font-bold">
        {{ t('tilawaLab.mistakes') }} · {{ lab.mistakes.value.length }}
      </h2>
      <p v-if="lab.mistakes.value.length === 0" class="text-sm text-[var(--muted)]">
        {{ t('tilawaLab.noMistakes') }}
      </p>
      <ul v-else class="space-y-1 text-sm">
        <li v-for="m in lab.mistakes.value" :key="m.id" class="flex justify-between gap-2">
          <span class="font-semibold">{{ m.errorClass }}</span>
          <span dir="ltr" class="text-[var(--muted)] tabular-nums"
            >{{ m.location.surah }}:{{ m.location.ayah }}:{{ m.location.word }}</span
          >
        </li>
      </ul>

      <template v-if="lab.unsure.value.length > 0">
        <h2 class="text-sm font-bold">
          {{ t('tilawaLab.unsure') }} · {{ lab.unsure.value.length }}
        </h2>
        <p class="text-xs text-[var(--muted)]">{{ t('tilawaLab.unsureHint') }}</p>
        <ul class="space-y-1 text-sm text-[var(--muted)]">
          <li v-for="m in lab.unsure.value" :key="m.id" class="flex justify-between gap-2">
            <span>{{ m.errorClass }}</span>
            <span dir="ltr" class="tabular-nums">{{ unsureAt(m) }}</span>
          </li>
        </ul>
      </template>

      <dl class="grid grid-cols-2 gap-2 text-xs">
        <div class="rounded-[12px] border border-[var(--hairline)] px-3 py-2">
          <dt class="text-[var(--muted)]">{{ t('tilawaLab.position') }}</dt>
          <dd dir="ltr" class="font-bold tabular-nums">{{ positionText }}</dd>
        </div>
        <div class="rounded-[12px] border border-[var(--hairline)] px-3 py-2">
          <dt class="text-[var(--muted)]">{{ t('tilawaLab.lag') }}</dt>
          <dd class="font-bold tabular-nums">{{ lagText }}</dd>
        </div>
        <div class="rounded-[12px] border border-[var(--hairline)] px-3 py-2">
          <dt class="text-[var(--muted)]">{{ t('tilawaLab.loadTime') }}</dt>
          <dd class="font-bold tabular-nums">
            {{ lab.loadMs.value === null ? '—' : `${(lab.loadMs.value / 1000).toFixed(1)} s` }}
          </dd>
        </div>
        <div class="rounded-[12px] border border-[var(--hairline)] px-3 py-2">
          <dt class="text-[var(--muted)]">{{ t('tilawaLab.engine') }}</dt>
          <dd dir="ltr" class="truncate font-bold">
            {{
              lab.model.value
                ? `${lab.model.value.tier} · ${lab.model.value.backend.replace('onnxruntime-web/', '')}`
                : '—'
            }}
          </dd>
        </div>
        <div class="col-span-2 rounded-[12px] border border-[var(--hairline)] px-3 py-2">
          <dt class="text-[var(--muted)]">{{ t('tilawaLab.verifier') }}</dt>
          <dd class="font-bold">{{ verifierText }}</dd>
        </div>
      </dl>

      <Button variant="secondary" class="w-full" data-testid="tilawa-report" @click="copyReport">
        {{ t('tilawaLab.copyReport') }}
      </Button>
    </Card>
  </div>
</template>
