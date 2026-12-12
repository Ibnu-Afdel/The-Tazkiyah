import { describe, expect, it } from 'vitest'
import {
  isInline,
  isValidPassage,
  occasionAt,
  parseReciteProgress,
  passageLabel,
  toggleReciteDone,
} from '@shared/recitations'

const H = 3_600_000
const times = { fajr: 5 * H, dhuhr: 12 * H, asr: 15 * H, maghrib: 18 * H, isha: 19.5 * H }

describe('recitations', () => {
  it('picks the occasion for the time of day', () => {
    expect(occasionAt(3 * H, times, false)).toBe('night')
    expect(occasionAt(8 * H, times, false)).toBe('morning_evening')
    expect(occasionAt(13 * H, times, false)).toBe('after_prayer')
    expect(occasionAt(16 * H, times, false)).toBe('morning_evening')
    expect(occasionAt(21 * H, times, false)).toBe('sleep')
    expect(occasionAt(8 * H, times, true)).toBe('friday')
    expect(occasionAt(21 * H, times, true)).toBe('sleep')
  })

  it('names and sizes passages', () => {
    expect(passageLabel({ surah: 2, from: 255 }, 'Al-Baqarah', 'Ayat al-Kursi')).toBe(
      'Ayat al-Kursi',
    )
    expect(passageLabel({ surah: 2, from: 285, to: 286 }, 'Al-Baqarah', 'x')).toBe(
      'Al-Baqarah 285–286',
    )
    expect(isInline({ surah: 112 }, 4)).toBe(true)
    expect(isInline({ surah: 67 }, 30)).toBe(false)
    expect(isValidPassage({ surah: 2, from: 285, to: 287 }, () => 286)).toBe(false)
    expect(isValidPassage({ surah: 2, from: 285, to: 286 }, () => 286)).toBe(true)
  })

  it('keeps only today’s progress and toggles cards', () => {
    const stale = JSON.stringify({ date: '2026-12-11', done: { sleep: [0] } })
    expect(parseReciteProgress(stale, '2026-12-12').done).toEqual({})
    const p = toggleReciteDone(parseReciteProgress(null, '2026-12-12'), 'sleep', 2)
    expect(p.done.sleep).toEqual([2])
    expect(toggleReciteDone(p, 'sleep', 2).done.sleep).toEqual([])
    expect(parseReciteProgress(JSON.stringify(p), '2026-12-12').done.sleep).toEqual([2])
  })
})
