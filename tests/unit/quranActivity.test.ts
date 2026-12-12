import { describe, expect, it } from 'vitest'
import { ayahRange, normalizeActivity, QURAN_ACTIVITY_MAX_SECONDS } from '@shared/quranActivity'

describe('quran activity', () => {
  it('accepts real ayahs and clamps time', () => {
    expect(normalizeActivity({ surah: 2, from: 255, to: 255, seconds: 0.2 })).toEqual({
      surah: 2,
      from: 255,
      to: 255,
      seconds: 1,
    })
    expect(normalizeActivity({ surah: 1, from: 1, to: 7, seconds: 99_999 })?.seconds).toBe(
      QURAN_ACTIVITY_MAX_SECONDS,
    )
  })

  it('rejects ranges outside the surah', () => {
    expect(normalizeActivity({ surah: 115, from: 1, to: 1, seconds: 5 })).toBeNull()
    expect(normalizeActivity({ surah: 112, from: 3, to: 2, seconds: 5 })).toBeNull()
    expect(normalizeActivity({ surah: 112, from: 1, to: 5, seconds: 5 })).toBeNull()
  })

  it('formats ranges the Quran Foundation way', () => {
    expect(ayahRange({ surah: 2, from: 285, to: 286 })).toBe('2:285-2:286')
  })
})
