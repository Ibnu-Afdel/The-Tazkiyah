// Reports ayahs read in Tazkiyah to the user's Quran.com account, when they have
// connected it. Quran.com is a bonus: a failed report never gets in the way.
import { onBeforeUnmount, ref, watch, type Ref } from 'vue'
import type { QuranSyncStatus } from '@shared/types'
import { apiRequest } from '@/lib/api'
import { useSessionStore } from '@/stores/session'

export interface AyahSpan {
  surah: number
  from: number
  to: number
}

/** Reading shorter than this is not reported (a quick look is not a reading). */
const MIN_READING_SECONDS = 15

export const quranSyncStatus = ref<QuranSyncStatus | null>(null)
let statusRequest: Promise<QuranSyncStatus | null> | null = null

export function loadQuranSyncStatus(force = false): Promise<QuranSyncStatus | null> {
  const session = useSessionStore()
  if (!session.flags.quranId || !session.isAuthenticated) return Promise.resolve(null)
  if (force) statusRequest = null
  statusRequest ??= apiRequest<QuranSyncStatus>('/quran/status')
    .then((status) => {
      quranSyncStatus.value = status
      return status
    })
    .catch(() => {
      statusRequest = null
      return null
    })
  return statusRequest
}

export async function reportReading(span: AyahSpan, seconds: number): Promise<void> {
  const status = await loadQuranSyncStatus()
  if (!status?.linked) return
  try {
    const res = await apiRequest<{ synced: boolean }>('/quran/activity', {
      method: 'POST',
      body: { ...span, seconds: Math.max(1, Math.round(seconds)) },
    })
    if (res.synced) quranSyncStatus.value = { ...status, lastSyncAt: new Date().toISOString() }
  } catch {
    // Offline or Quran.com unavailable: the reading still counts in Tazkiyah.
  }
}

/** Starts timing; call the result with the ayahs once they are read (a card finished). */
export function startReading(): (spans: AyahSpan[]) => void {
  let startedAt = Date.now()
  return (spans) => {
    const seconds = (Date.now() - startedAt) / 1000
    startedAt = Date.now()
    for (const span of spans) void reportReading(span, seconds / Math.max(1, spans.length))
  }
}

/**
 * Follows which ayahs of a surah scroll into view (elements with id `ayah-<n>`)
 * and reports the span read when the surah changes or the page closes.
 */
export function useReadingTracker(surah: Ref<number>, view: Ref<string | null>): void {
  let observer: IntersectionObserver | null = null
  let startedAt = Date.now()
  let low: number | null = null
  let high: number | null = null

  function flush(forSurah: number): void {
    const seconds = (Date.now() - startedAt) / 1000
    if (low !== null && high !== null && seconds >= MIN_READING_SECONDS) {
      void reportReading({ surah: forSurah, from: low, to: high }, seconds)
    }
    low = null
    high = null
    startedAt = Date.now()
  }

  function observe(): void {
    observer?.disconnect()
    if (typeof IntersectionObserver === 'undefined') return
    observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue
          const n = Number(entry.target.id.slice('ayah-'.length))
          if (!Number.isInteger(n) || n < 1) continue
          low = low === null ? n : Math.min(low, n)
          high = high === null ? n : Math.max(high, n)
        }
      },
      { threshold: 0.6 },
    )
    for (const el of document.querySelectorAll('[id^="ayah-"]')) observer.observe(el)
  }

  watch(surah, (_next, previous) => flush(previous))
  // `view` names what is on screen (null while loading); re-observe when it changes.
  watch(view, (current) => {
    if (current) requestAnimationFrame(observe)
  })

  const onHide = () => {
    if (document.visibilityState === 'hidden') flush(surah.value)
  }
  document.addEventListener('visibilitychange', onHide)

  onBeforeUnmount(() => {
    document.removeEventListener('visibilitychange', onHide)
    observer?.disconnect()
    flush(surah.value)
  })
}
