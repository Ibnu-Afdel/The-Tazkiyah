import { TOTAL_MUSHAF_PAGES } from './khatm'

export interface MushafJuzStart {
  juz: number
  startPage: number
  surah: number
  ayah: number
}

/**
 * Standard 604-page Madani Mushaf Juz boundaries (QPC Hafs / Quran Foundation v4).
 */
export const MUSHAF_JUZ_STARTS: readonly MushafJuzStart[] = [
  { juz: 1, startPage: 1, surah: 1, ayah: 1 },
  { juz: 2, startPage: 22, surah: 2, ayah: 142 },
  { juz: 3, startPage: 42, surah: 2, ayah: 253 },
  { juz: 4, startPage: 62, surah: 3, ayah: 93 },
  { juz: 5, startPage: 82, surah: 4, ayah: 24 },
  { juz: 6, startPage: 102, surah: 4, ayah: 148 },
  { juz: 7, startPage: 121, surah: 5, ayah: 82 },
  { juz: 8, startPage: 142, surah: 6, ayah: 111 },
  { juz: 9, startPage: 162, surah: 7, ayah: 88 },
  { juz: 10, startPage: 182, surah: 8, ayah: 41 },
  { juz: 11, startPage: 201, surah: 9, ayah: 93 },
  { juz: 12, startPage: 222, surah: 11, ayah: 6 },
  { juz: 13, startPage: 242, surah: 12, ayah: 53 },
  { juz: 14, startPage: 262, surah: 15, ayah: 1 },
  { juz: 15, startPage: 282, surah: 17, ayah: 1 },
  { juz: 16, startPage: 302, surah: 18, ayah: 75 },
  { juz: 17, startPage: 322, surah: 21, ayah: 1 },
  { juz: 18, startPage: 342, surah: 23, ayah: 1 },
  { juz: 19, startPage: 362, surah: 25, ayah: 21 },
  { juz: 20, startPage: 382, surah: 27, ayah: 56 },
  { juz: 21, startPage: 402, surah: 29, ayah: 46 },
  { juz: 22, startPage: 422, surah: 33, ayah: 31 },
  { juz: 23, startPage: 442, surah: 36, ayah: 28 },
  { juz: 24, startPage: 462, surah: 39, ayah: 32 },
  { juz: 25, startPage: 482, surah: 41, ayah: 47 },
  { juz: 26, startPage: 502, surah: 46, ayah: 1 },
  { juz: 27, startPage: 522, surah: 51, ayah: 31 },
  { juz: 28, startPage: 542, surah: 58, ayah: 1 },
  { juz: 29, startPage: 562, surah: 67, ayah: 1 },
  { juz: 30, startPage: 582, surah: 78, ayah: 1 },
]

/**
 * Maps a Madani Mushaf page (1..604) to the starting Surah and Ayah of its Juz.
 */
export function khatmPageToTarget(page: number): { juz: number; surah: number; ayah: number } {
  const clamped = Math.max(1, Math.min(TOTAL_MUSHAF_PAGES, Math.floor(page || 1)))
  let match = MUSHAF_JUZ_STARTS[0]!
  for (const entry of MUSHAF_JUZ_STARTS) {
    if (entry.startPage <= clamped) {
      match = entry
    } else {
      break
    }
  }
  return { juz: match.juz, surah: match.surah, ayah: match.ayah }
}
