// Tilawa test bench (D-030): follows a recitation on the device and flags memorization
// mistakes, to learn whether Tilawa works on real phones before Hifz uses it.
// Audio never leaves the device; Tilawa's own usage counts are turned off.
import { computed, ref, shallowRef } from 'vue'
import type { CheckerEvent, EngineEvent, WordRef } from '@tilawa/core'
import type { Microphone, Tilawa } from '@tilawa/core/web'

export type LabPhase = 'idle' | 'loading' | 'listening' | 'stopping' | 'done' | 'error'
export type LabError = 'micDenied' | 'micUnavailable' | 'micInsecure' | 'loadFailed' | 'failed'
export type LoadStage = 'model' | 'reference' | 'warmup'
export type TrackerState = 'acquiring' | 'locked' | 'ambiguous' | 'lost'

export interface LabPassage {
  surah: number
  fromAyah: number
  toAyah: number
}

export interface LabStart {
  passage: LabPassage
  /** Memorization keeps the tracker inside the passage; free finds the place anywhere. */
  memorize: boolean
  pronunciation: boolean
  tier: 'auto' | 'lite' | 'full'
}

const MEMORIZATION_CLASSES = new Set<string>([
  'wrong_word',
  'omitted_word',
  'added_word',
  'skipped_passage',
])

/** One instance for the page: loading the model is the slow part, sessions are cheap. */
let tilawa: Promise<Tilawa> | null = null
let loadedTier: LabStart['tier'] | null = null
type WebModule = typeof import('@tilawa/core/web')
let web: WebModule | null = null
const loadWeb = (): Promise<WebModule> => import('@tilawa/core/web').then((m) => (web = m))

export function useTilawaLab() {
  const phase = ref<LabPhase>('idle')
  const error = ref<LabError | null>(null)
  const errorDetail = ref('')
  const stage = ref<LoadStage>('model')
  const fraction = ref(0)
  const fromCache = ref(false)
  const loadMs = ref<number | null>(null)
  const model = shallowRef<Tilawa['model'] | null>(null)
  const tracker = ref<TrackerState>('acquiring')
  const current = ref<WordRef | null>(null)
  const levelDb = ref(-100)
  const eventCount = ref(0)
  const firstLockMs = ref<number | null>(null)
  const maxLagMs = ref(0)
  const startedAt = ref(0)
  const elapsedMs = ref(0)
  const sampleRate = ref<number | null>(null)
  const open = ref(new Map<string, CheckerEvent>())
  /** Audio that reached Tilawa, and how far its results have got: a gap means it is falling behind. */
  const heardMs = ref(0)
  const processedMs = ref(0)
  /** Errors on the page during a run; a phone's console is out of reach, so they go in the report. */
  const pageErrors = ref<string[]>([])

  let mic: Microphone | null = null
  let timer: ReturnType<typeof setInterval> | null = null
  let sessionNow: (() => number) | null = null

  /** Mistakes worth showing: confirmed ones, and omissions still owed. */
  const mistakes = computed(() =>
    [...open.value.values()]
      .filter((e) => e.state === 'confirmed' || (e.state === 'suspected' && e.due))
      .sort((a, b) => a.timeMs - b.timeMs),
  )
  /**
   * Pronunciation notes Tilawa was not sure of: it confirms one only when it is at least 75%
   * sure the word lined up, so on a phone microphone many arrive as `uncertain`. Shown apart.
   */
  const unsure = computed(() =>
    [...open.value.values()]
      .filter((e) => e.state === 'uncertain')
      .sort((a, b) => a.timeMs - b.timeMs),
  )
  /** Null before loading; false when the v5 pronunciation model could not be loaded. */
  const verifierLoaded = computed(() => (model.value ? Boolean(model.value.wordVerifier) : null))

  function reset(): void {
    error.value = null
    errorDetail.value = ''
    tracker.value = 'acquiring'
    current.value = null
    eventCount.value = 0
    firstLockMs.value = null
    maxLagMs.value = 0
    elapsedMs.value = 0
    heardMs.value = 0
    processedMs.value = 0
    pageErrors.value = []
    open.value = new Map()
  }

  function onEvent(e: EngineEvent, memorize: boolean): void {
    eventCount.value += 1
    if (e.type !== 'capabilities') processedMs.value = Math.max(processedMs.value, e.timeMs)
    if (e.type === 'position') {
      tracker.value = e.state
      if (e.state === 'locked' && firstLockMs.value === null) firstLockMs.value = e.timeMs
      const word = memorize
        ? e.expected
        : e.state === 'locked'
          ? (e.observed[0]?.word ?? null)
          : null
      if (word) current.value = word
      if (sessionNow) maxLagMs.value = Math.max(maxLagMs.value, sessionNow() - e.timeMs)
    } else if (e.type === 'checker') {
      const next = new Map(open.value)
      const keepUnsure = e.state === 'uncertain' && !MEMORIZATION_CLASSES.has(e.errorClass)
      if (e.state === 'resolved' || (e.state === 'uncertain' && !keepUnsure)) next.delete(e.id)
      else next.set(e.id, e)
      open.value = next
    }
  }

  function noteError(message: string): void {
    if (pageErrors.value.length < 8) pageErrors.value = [...pageErrors.value, message.slice(0, 300)]
  }
  const onWindowError = (e: ErrorEvent): void => noteError(`error: ${e.message}`)
  const onRejection = (e: PromiseRejectionEvent): void =>
    noteError(
      `rejection: ${e.reason instanceof Error ? `${e.reason.name}: ${e.reason.message}` : String(e.reason)}`,
    )
  function watchErrors(on: boolean): void {
    if (on) {
      window.addEventListener('error', onWindowError)
      window.addEventListener('unhandledrejection', onRejection)
    } else {
      window.removeEventListener('error', onWindowError)
      window.removeEventListener('unhandledrejection', onRejection)
    }
  }

  function fail(e: unknown): void {
    phase.value = 'error'
    const name = e instanceof Error ? e.name : ''
    const reason = (e as { reason?: string } | null)?.reason
    if (name === 'MicrophoneError') {
      error.value =
        reason === 'denied'
          ? 'micDenied'
          : reason === 'insecure-context'
            ? 'micInsecure'
            : 'micUnavailable'
    } else if (
      name === 'TilawaLoadError' ||
      name === 'ModelIntegrityError' ||
      name === 'ModelBudgetError'
    ) {
      error.value = 'loadFailed'
    } else {
      error.value = 'failed'
    }
    errorDetail.value = e instanceof Error ? `${e.name}: ${e.message}` : String(e)
  }

  /** Call straight from the tap: iOS only opens the microphone inside the gesture. */
  async function start(opts: LabStart): Promise<void> {
    if (phase.value === 'loading' || phase.value === 'listening' || phase.value === 'stopping')
      return
    reset()
    watchErrors(true)
    // Before any await: iOS only opens the microphone inside the tap. preload() makes
    // sure the library is already here; if it is not, the tap waits for it once.
    const lib = web ?? (await loadWeb())
    const prepared = lib.prepareMicrophone()
    try {
      phase.value = 'loading'
      if (!tilawa || loadedTier !== opts.tier) {
        if (tilawa) await (await tilawa).dispose().catch(() => undefined)
        const t0 = performance.now()
        loadedTier = opts.tier
        tilawa = lib.createTilawa({
          tier: opts.tier,
          telemetry: false,
          onProgress: (p) => {
            stage.value = p.stage
            fraction.value = p.fraction
            fromCache.value = p.fromCache
          },
        })
        tilawa.catch(() => {
          tilawa = null
          loadedTier = null
        })
        await tilawa
        loadMs.value = Math.round(performance.now() - t0)
      }
      const engine = await tilawa
      model.value = engine.model
      const policy = { pronunciation: opts.pronunciation, confirm: { after: 'next-word' as const } }
      const session = opts.memorize
        ? engine.startMemorization(opts.passage, policy)
        : engine.startFreeRecitation(policy)
      sessionNow = () => session.now()
      session.subscribe((e) => onEvent(e, opts.memorize))
      mic = await engine.listen(session, {
        prepared,
        onLevel: (db) => (levelDb.value = db),
        onError: (e) => {
          noteError(`inference: ${e instanceof Error ? `${e.name}: ${e.message}` : String(e)}`)
          fail(e)
        },
      })
      sampleRate.value = mic.sampleRate
      startedAt.value = performance.now()
      timer = setInterval(() => {
        elapsedMs.value = performance.now() - startedAt.value
        if (sessionNow) heardMs.value = sessionNow()
      }, 250)
      phase.value = 'listening'
    } catch (e) {
      prepared.release()
      fail(e)
    }
  }

  async function stop(): Promise<void> {
    if (!mic || phase.value !== 'listening') return
    phase.value = 'stopping'
    try {
      await mic.stop()
      phase.value = 'done'
    } catch (e) {
      fail(e)
    } finally {
      mic = null
      if (timer) clearInterval(timer)
      timer = null
      if (sessionNow) heardMs.value = sessionNow()
      watchErrors(false)
    }
  }

  /** Loads the library code (not the model) so the tap can open the microphone at once. */
  function preload(): void {
    if (!web) void loadWeb().catch(() => undefined)
  }

  function dispose(): void {
    if (mic) void mic.stop().catch(() => undefined)
    mic = null
    if (timer) clearInterval(timer)
    watchErrors(false)
  }

  /** What the tester copies back to us: the device and how Tilawa ran on it. No audio, no words. */
  function report(opts: LabStart): string {
    const nav = navigator as Navigator & { deviceMemory?: number }
    return JSON.stringify(
      {
        when: new Date().toISOString(),
        userAgent: navigator.userAgent,
        deviceMemoryGb: nav.deviceMemory ?? null,
        cpuCores: navigator.hardwareConcurrency ?? null,
        crossOriginIsolated: globalThis.crossOriginIsolated ?? false,
        options: opts,
        phase: phase.value,
        error: error.value ? `${error.value} (${errorDetail.value})` : null,
        model: model.value
          ? {
              id: model.value.id,
              tier: model.value.tier,
              backend: model.value.backend,
              fallbacks: model.value.fallbacks,
              pronunciationModel: model.value.wordVerifier?.id ?? null,
            }
          : null,
        loadMs: loadMs.value,
        fromCache: fromCache.value,
        micSampleRate: sampleRate.value,
        recitedSeconds: Math.round(elapsedMs.value / 1000),
        heardSeconds: Math.round(heardMs.value / 100) / 10,
        processedSeconds: Math.round(processedMs.value / 100) / 10,
        tracker: tracker.value,
        pageErrors: pageErrors.value,
        firstLockMs: firstLockMs.value,
        maxLagMs: Math.round(maxLagMs.value),
        events: eventCount.value,
        mistakes: mistakes.value.map((m) => ({
          class: m.errorClass,
          at: `${m.location.surah}:${m.location.ayah}:${m.location.word}`,
        })),
        unsure: unsure.value.map((m) => ({
          class: m.errorClass,
          at: `${m.location.surah}:${m.location.ayah}:${m.location.word}`,
          confidence: Math.round(m.confidence * 100) / 100,
        })),
      },
      null,
      1,
    )
  }

  return {
    phase,
    error,
    errorDetail,
    stage,
    fraction,
    fromCache,
    loadMs,
    model,
    tracker,
    current,
    levelDb,
    eventCount,
    firstLockMs,
    maxLagMs,
    elapsedMs,
    heardMs,
    processedMs,
    sampleRate,
    mistakes,
    unsure,
    verifierLoaded,
    start,
    stop,
    preload,
    dispose,
    report,
  }
}
