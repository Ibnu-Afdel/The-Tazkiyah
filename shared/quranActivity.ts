// What Tazkiyah reports to a user's Quran.com account: ayahs read and for how long.

/** Ayahs per surah, 1..114 (Hafs, as in content/quran). */
export const AYAH_COUNTS: readonly number[] = [
  7, 286, 200, 176, 120, 165, 206, 75, 129, 109, 123, 111, 43, 52, 99, 128, 111, 110, 98, 135, 112,
  78, 118, 64, 77, 227, 93, 88, 69, 60, 34, 30, 73, 54, 45, 83, 182, 88, 75, 85, 54, 53, 89, 59, 37,
  35, 38, 29, 18, 45, 60, 49, 62, 55, 78, 96, 29, 22, 24, 13, 14, 11, 11, 18, 12, 12, 30, 52, 52,
  44, 28, 28, 20, 56, 40, 31, 50, 40, 46, 42, 29, 19, 36, 25, 22, 17, 19, 26, 30, 20, 15, 21, 11, 8,
  8, 19, 5, 8, 8, 11, 11, 8, 3, 9, 5, 4, 7, 3, 6, 3, 5, 4, 5, 6,
]

/** Longest time one report credits; a page left open overnight is not an hour of reading. */
export const QURAN_ACTIVITY_MAX_SECONDS = 30 * 60

export interface QuranActivity {
  surah: number
  from: number
  to: number
  seconds: number
}

/** The activity if it names real ayahs, with its time clamped to 1 s..30 min; otherwise null. */
export function normalizeActivity(a: QuranActivity): QuranActivity | null {
  const count = AYAH_COUNTS[a.surah - 1]
  if (!Number.isInteger(a.surah) || count === undefined) return null
  if (!Number.isInteger(a.from) || !Number.isInteger(a.to)) return null
  if (a.from < 1 || a.to < a.from || a.to > count) return null
  if (!Number.isFinite(a.seconds)) return null
  const seconds = Math.min(QURAN_ACTIVITY_MAX_SECONDS, Math.max(1, Math.round(a.seconds)))
  return { surah: a.surah, from: a.from, to: a.to, seconds }
}

/** Quran Foundation's range format: "chapter:verse-chapter:verse", inclusive. */
export function ayahRange(a: Pick<QuranActivity, 'surah' | 'from' | 'to'>): string {
  return `${a.surah}:${a.from}-${a.surah}:${a.to}`
}
