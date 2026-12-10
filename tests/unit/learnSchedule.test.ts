import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import type { ChaptersFile } from '@shared/contentSchema'
import {
  buildLearnSchedule,
  fnv1a32,
  getEventCard,
  isChapterOpen,
  isLessonUnlocked,
} from '@shared/learnSchedule'

const enChaptersFile = JSON.parse(
  readFileSync(join(process.cwd(), 'content', 'learn', 'en', 'chapters.json'), 'utf8'),
) as ChaptersFile
const CHAPTERS = enChaptersFile.chapters

describe('shared/learnSchedule', () => {
  it('locks future months (Rajab locked in Jumada II) and keeps Foundations open', () => {
    const f00 = CHAPTERS.find((c) => c.id === 'f00')!
    const m06 = CHAPTERS.find((c) => c.id === 'm06')!
    const m07 = CHAPTERS.find((c) => c.id === 'm07')!
    const e07 = CHAPTERS.find((c) => c.id === 'e07')!

    expect(isChapterOpen(f00, 1)).toBe(true)
    expect(isChapterOpen(m06, 6)).toBe(true)
    expect(isChapterOpen(m07, 6)).toBe(false)
    expect(isChapterOpen(e07, 6)).toBe(false)
    expect(isChapterOpen(m07, 7)).toBe(true)
    expect(isChapterOpen(m06, 7)).toBe(true)

    expect(isLessonUnlocked('m07_l1', CHAPTERS, 1, 1448, 6, 15, [])).toBe(false)
    expect(isLessonUnlocked('f00_l1', CHAPTERS, 1, 1448, 6, 15, [])).toBe(true)
  })

  it('shows e09_d05 on Ramadan day 5 with catch-up for earlier days', () => {
    const schedule = buildLearnSchedule({
      chapters: CHAPTERS,
      userId: 1,
      hijriYear: 1448,
      hijriMonth: 9,
      hijriDay: 5,
      doneLessons: [{ lessonId: 'e09_d01', completedAt: '2027-02-08T10:00:00Z' }],
      passedChapters: [],
      quickReviewDoneToday: false,
    })

    expect(schedule.eventCard).toEqual({
      kind: 'season',
      chapterId: 'e09',
      lessonId: 'e09_d05',
      catchUpLessonIds: ['e09_d02', 'e09_d03', 'e09_d04'],
      done: false,
    })
    expect(isLessonUnlocked('e09_d05', CHAPTERS, 1, 1448, 9, 5, [])).toBe(true)
    expect(isLessonUnlocked('e09_d06', CHAPTERS, 1, 1448, 9, 5, [])).toBe(false)
  })

  it('shows White Days on a season quiet day after its last lesson is done', () => {
    // In Muharram (month 1), e01 runs days 1..10. On day 13 after e01_d10 is done, White Days (m01_l3) shows.
    const cardAfterDone = getEventCard(CHAPTERS, 1, 1448, 1, 13, [
      { lessonId: 'e01_d10', completedAt: '2026-06-25T10:00:00Z' },
    ])
    expect(cardAfterDone).toEqual({
      kind: 'white_days',
      chapterId: 'm01',
      lessonId: 'm01_l3',
      done: false,
    })

    // While e01_d10 is NOT done, season catch-up takes priority over White Days
    const cardBeforeDone = getEventCard(CHAPTERS, 1, 1448, 1, 13, [])
    expect(cardBeforeDone?.kind).toBe('season')
    expect(cardBeforeDone?.lessonId).toBe('e01_d10')
  })

  it('keeps the deterministic FNV-1a surprise pick stable for 6 days after completion', () => {
    // Find a userId where month 6 triggers a surprise on day 16..24
    let chosenUserId = -1
    let startDay = 16
    for (let uid = 1; uid <= 50; uid++) {
      const h = fnv1a32(`${uid}:1448:6`)
      if (h % 3 !== 0) {
        chosenUserId = uid
        startDay = 16 + ((h >>> 2) % 9)
        break
      }
    }
    expect(chosenUserId).toBeGreaterThan(0)

    const nowMs = Date.parse('2026-12-09T12:00:00Z')
    const initial = getEventCard(CHAPTERS, chosenUserId, 1448, 6, startDay, [], nowMs)
    expect(initial?.kind).toBe('surprise')

    // Complete that surprise lesson 3 days ago: pick must stay identical within 6 days
    const threeDaysAgo = new Date(nowMs - 3 * 86_400_000).toISOString()
    const afterDone = getEventCard(
      CHAPTERS,
      chosenUserId,
      1448,
      6,
      startDay + 1,
      [{ lessonId: initial!.lessonId, completedAt: threeDaysAgo }],
      nowMs,
    )
    expect(afterDone).toEqual({
      kind: 'surprise',
      chapterId: initial!.chapterId,
      lessonId: initial!.lessonId,
      done: true,
    })
  })

  it('groups chapters into This month, Next month, Other months, and moves finished Foundations', () => {
    const f00 = CHAPTERS.find((c) => c.id === 'f00')!
    const doneFoundations = f00.lessonIds.map((lessonId) => ({
      lessonId,
      completedAt: '2026-12-01T10:00:00Z',
    }))

    const notDoneSchedule = buildLearnSchedule({
      chapters: CHAPTERS,
      userId: 1,
      hijriYear: 1448,
      hijriMonth: 6,
      hijriDay: 5,
      doneLessons: [],
      passedChapters: [],
      quickReviewDoneToday: false,
    })
    expect(notDoneSchedule.thisMonth.map((v) => v.chapter.id)).toEqual(['m06', 'f00'])
    expect(notDoneSchedule.nextMonth.map((v) => v.chapter.id)).toEqual(['m07', 'e07'])
    expect(notDoneSchedule.showQuickReview).toBe(false)
    expect(notDoneSchedule.otherMonths[0]?.chapter.id).toBe('m08')

    const doneSchedule = buildLearnSchedule({
      chapters: CHAPTERS,
      userId: 1,
      hijriYear: 1448,
      hijriMonth: 6,
      hijriDay: 5,
      doneLessons: doneFoundations,
      passedChapters: [],
      quickReviewDoneToday: false,
    })
    expect(doneSchedule.thisMonth.map((v) => v.chapter.id)).toEqual(['m06'])
    expect(doneSchedule.showQuickReview).toBe(true)
    expect(doneSchedule.otherMonths[doneSchedule.otherMonths.length - 1]?.chapter.id).toBe('f00')
  })
})
