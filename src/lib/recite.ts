// Recite: the recitations file, today's progress on this device, and the occasion
// that fits the time of day (from prayer times when a location is set).
import { computed, ref } from 'vue'
import { parseLocalDate } from '@shared/calendar'
import { computePrayerTimes } from '@shared/prayer'
import {
  occasionAt,
  parseReciteProgress,
  toggleReciteDone,
  type RecitationOccasion,
  type RecitationsFile,
  type ReciteProgress,
} from '@shared/recitations'
import { useSessionStore } from '@/stores/session'

const PROGRESS_KEY = 'tazkiyah_recite_done_v1'
let cachedFile: Promise<RecitationsFile> | null = null

export function loadRecitations(version: string): Promise<RecitationsFile> {
  cachedFile ??= fetch(`/content/quran/recitations.json?v=${encodeURIComponent(version)}`)
    .then((res) => {
      if (!res.ok) throw new Error(`recitations ${res.status}`)
      return res.json() as Promise<RecitationsFile>
    })
    .catch((err: unknown) => {
      cachedFile = null
      throw err
    })
  return cachedFile
}

export const reciteProgress = ref<ReciteProgress>({ date: '', done: {} })

export function loadReciteProgress(date: string): void {
  if (reciteProgress.value.date === date) return
  let raw: string | null = null
  try {
    raw = localStorage.getItem(PROGRESS_KEY)
  } catch {
    raw = null
  }
  reciteProgress.value = parseReciteProgress(raw, date)
}

export function toggleDone(occasion: RecitationOccasion, index: number): void {
  reciteProgress.value = toggleReciteDone(reciteProgress.value, occasion, index)
  try {
    localStorage.setItem(PROGRESS_KEY, JSON.stringify(reciteProgress.value))
  } catch {
    // Storage blocked: progress lasts until the app closes.
  }
}

/** Clock times used when no prayer location is set. */
const FALLBACK_HOURS = { fajr: 5, dhuhr: 12, asr: 15.5, maghrib: 18, isha: 19.5 }

/** The occasion that fits now, by today's prayer times or a plain clock. */
export function useCurrentOccasion() {
  const session = useSessionStore()
  return computed<RecitationOccasion>(() => {
    const localDate = session.dates?.localDate
    const now = new Date()
    const { year, month, day } = localDate
      ? parseLocalDate(localDate)
      : { year: now.getFullYear(), month: now.getMonth() + 1, day: now.getDate() }
    const isFriday = new Date(year, month - 1, day).getDay() === 5
    const s = session.settings
    if (localDate && s && s.prayerLat !== null && s.prayerLon !== null) {
      const t = computePrayerTimes({
        lat: s.prayerLat,
        lon: s.prayerLon,
        localDate,
        method: s.prayerMethod,
        asrMethod: s.asrMethod,
      })
      return occasionAt(
        now.getTime(),
        {
          fajr: t.fajr.getTime(),
          dhuhr: t.dhuhr.getTime(),
          asr: t.asr.getTime(),
          maghrib: t.maghrib.getTime(),
          isha: t.isha.getTime(),
        },
        isFriday,
      )
    }
    const startOfDay = new Date(year, month - 1, day).getTime()
    const at = (h: number) => startOfDay + h * 3_600_000
    return occasionAt(
      now.getTime(),
      {
        fajr: at(FALLBACK_HOURS.fajr),
        dhuhr: at(FALLBACK_HOURS.dhuhr),
        asr: at(FALLBACK_HOURS.asr),
        maghrib: at(FALLBACK_HOURS.maghrib),
        isha: at(FALLBACK_HOURS.isha),
      },
      isFriday,
    )
  })
}
