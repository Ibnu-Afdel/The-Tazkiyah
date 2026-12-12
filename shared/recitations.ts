// Surahs and ayahs the Sunnah ties to a time of day (morning and evening, before
// sleep, Friday...). The list and its narrations are seed content in
// content/quran/recitations.json (needs review); this file holds its shape and
// the time rules.

export const RECITATION_OCCASIONS = [
  'morning_evening',
  'sleep',
  'night',
  'after_prayer',
  'friday',
  'anytime',
] as const
export type RecitationOccasion = (typeof RECITATION_OCCASIONS)[number]

/** A whole surah, or ayahs `from`..`to` of it. */
export interface RecitationPassage {
  surah: number
  from?: number
  to?: number
}

export interface RecitationItem {
  passages: RecitationPassage[]
  /** How many times to recite it (3 for the Mu'awwidhat). */
  repeat?: number
  /** `en` sums the narration up; `ar` quotes its Arabic; null where not provided. */
  virtue: { en: string; am: string | null; ar: string | null }
  source: string
  sourceAr: string
  url?: string
}

export interface RecitationsFile {
  _status: string
  _note: string
  occasions: { id: RecitationOccasion; items: RecitationItem[] }[]
}

/** Passages of up to this many ayahs are read on their card; longer ones open the reader. */
export const RECITE_INLINE_MAX = 15

/** The ayahs a passage covers in a surah of `count` ayahs. */
export function passageSpan(p: RecitationPassage, count: number): { from: number; to: number } {
  return p.from === undefined ? { from: 1, to: count } : { from: p.from, to: p.to ?? p.from }
}

export function isInline(p: RecitationPassage, count: number): boolean {
  const { from, to } = passageSpan(p, count)
  return to - from + 1 <= RECITE_INLINE_MAX
}

export function isValidPassage(
  p: RecitationPassage,
  ayahs: (surah: number) => number | undefined,
): boolean {
  if (!Number.isInteger(p.surah)) return false
  const count = ayahs(p.surah)
  if (count === undefined) return false
  if (p.from === undefined) return p.to === undefined
  const to = p.to ?? p.from
  return (
    Number.isInteger(p.from) && Number.isInteger(to) && p.from >= 1 && to >= p.from && to <= count
  )
}

/** How a passage is named: "Al-Mulk", "Al-Baqarah 285–286", or `ayatAlKursi` for 2:255. */
export function passageLabel(p: RecitationPassage, surahName: string, ayatAlKursi: string): string {
  if (p.surah === 2 && p.from === 255 && (p.to ?? 255) === 255) return ayatAlKursi
  if (p.from === undefined) return surahName
  const to = p.to ?? p.from
  return to === p.from ? `${surahName} ${p.from}` : `${surahName} ${p.from}–${to}`
}

/** Today's prayer times (ms) the time rules need. */
export interface DayTimes {
  fajr: number
  dhuhr: number
  asr: number
  isha: number
  maghrib: number
}

/**
 * The occasion that fits `now` best: Friday (Fajr to Maghrib), then morning
 * (Fajr to Dhuhr), evening (Asr to Isha), before sleep (after Isha) or the night
 * (before Fajr). Between Dhuhr and Asr on other days: after prayer.
 */
export function occasionAt(now: number, times: DayTimes, isFriday: boolean): RecitationOccasion {
  if (isFriday && now >= times.fajr && now < times.maghrib) return 'friday'
  if (now < times.fajr) return 'night'
  if (now < times.dhuhr) return 'morning_evening'
  if (now >= times.isha) return 'sleep'
  if (now >= times.asr) return 'morning_evening'
  return 'after_prayer'
}

/** Cards finished today, per occasion. Only today's are kept, so each day starts fresh. */
export interface ReciteProgress {
  date: string
  done: Partial<Record<RecitationOccasion, number[]>>
}

export function parseReciteProgress(raw: string | null, date: string): ReciteProgress {
  try {
    const parsed = JSON.parse(raw ?? '') as Partial<ReciteProgress>
    if (parsed.date !== date || typeof parsed.done !== 'object' || parsed.done === null) {
      return { date, done: {} }
    }
    const done: ReciteProgress['done'] = {}
    for (const id of RECITATION_OCCASIONS) {
      const list = parsed.done[id]
      if (Array.isArray(list)) {
        done[id] = [...new Set(list.filter((i) => Number.isInteger(i) && i >= 0))].sort(
          (a, b) => a - b,
        )
      }
    }
    return { date, done }
  } catch {
    return { date, done: {} }
  }
}

export function toggleReciteDone(
  progress: ReciteProgress,
  occasion: RecitationOccasion,
  index: number,
): ReciteProgress {
  const list = progress.done[occasion] ?? []
  const next = list.includes(index)
    ? list.filter((i) => i !== index)
    : [...list, index].sort((a, b) => a - b)
  return { ...progress, done: { ...progress.done, [occasion]: next } }
}
