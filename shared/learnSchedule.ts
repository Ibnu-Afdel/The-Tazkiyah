import { QUICK_REVIEW_MIN_LESSONS } from './constants'
import type { ChapterScheduleMeta } from './contentSchema'

export type { ChapterScheduleMeta }

export type LessonSlotState = 'done' | 'next' | 'open' | 'locked'

export interface LessonProgressEntry {
  lessonId: string
  completedAt: string
}

export interface ChapterScheduleView<T extends ChapterScheduleMeta = ChapterScheduleMeta> {
  chapter: T
  locked: boolean
  opensInMonth: number | null
  doneCount: number
  totalCount: number
  lessonStates: Record<string, LessonSlotState>
  reviewUnlocked: boolean
  reviewPassed: boolean
}

export type EventCard =
  | {
      kind: 'season'
      chapterId: string
      lessonId: string
      catchUpLessonIds: string[]
      done: boolean
    }
  | {
      kind: 'white_days'
      chapterId: string
      lessonId: string
      done: boolean
    }
  | {
      kind: 'surprise'
      chapterId: string
      lessonId: string
      done: boolean
    }

export interface LearnScheduleResult<T extends ChapterScheduleMeta = ChapterScheduleMeta> {
  eventCard: EventCard | null
  thisMonth: ChapterScheduleView<T>[]
  showQuickReview: boolean
  nextMonth: ChapterScheduleView<T>[]
  otherMonths: ChapterScheduleView<T>[]
}

export interface LearnScheduleInput<T extends ChapterScheduleMeta = ChapterScheduleMeta> {
  chapters: readonly T[]
  userId: number
  hijriYear: number
  hijriMonth: number
  hijriDay: number
  nowMs?: number
  doneLessons: readonly LessonProgressEntry[]
  passedChapters: readonly string[]
  quickReviewDoneToday: boolean
}

const SIX_DAYS_MS = 6 * 86_400_000

export function fnv1a32(input: string): number {
  let hash = 0x811c9dc5
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i)
    hash = Math.imul(hash, 0x01000193)
  }
  return hash >>> 0
}

export function isChapterOpen(chapter: ChapterScheduleMeta, hijriMonth: number): boolean {
  if (chapter.month === null) return true
  return chapter.month <= hijriMonth
}

export function isLessonOpenInChapter(
  chapter: ChapterScheduleMeta,
  lessonIndex: number,
  hijriMonth: number,
  hijriDay: number,
): boolean {
  if (!isChapterOpen(chapter, hijriMonth)) return false
  if (chapter.month === null || chapter.month < hijriMonth) return true
  if (!chapter.days) return true
  const openDay = chapter.days[lessonIndex]
  if (openDay === undefined) return true
  return hijriDay >= openDay
}

export function buildChapterView<T extends ChapterScheduleMeta>(
  chapter: T,
  hijriMonth: number,
  hijriDay: number,
  doneSet: ReadonlySet<string>,
  passedChapterSet: ReadonlySet<string>,
): ChapterScheduleView<T> {
  const locked = !isChapterOpen(chapter, hijriMonth)
  const lessonStates: Record<string, LessonSlotState> = {}
  let foundNext = false
  let doneCount = 0

  for (let i = 0; i < chapter.lessonIds.length; i++) {
    const lessonId = chapter.lessonIds[i]!
    const done = doneSet.has(lessonId)
    if (done) {
      doneCount++
      lessonStates[lessonId] = 'done'
      continue
    }

    if (locked || !isLessonOpenInChapter(chapter, i, hijriMonth, hijriDay)) {
      lessonStates[lessonId] = 'locked'
      continue
    }

    if (!foundNext) {
      foundNext = true
      lessonStates[lessonId] = 'next'
    } else {
      lessonStates[lessonId] = 'open'
    }
  }

  return {
    chapter,
    locked,
    opensInMonth: locked ? chapter.month : null,
    doneCount,
    totalCount: chapter.lessonIds.length,
    lessonStates,
    reviewUnlocked: !locked && doneCount === chapter.lessonIds.length,
    reviewPassed: passedChapterSet.has(chapter.id),
  }
}

export function pickSurpriseLesson(
  chapters: readonly ChapterScheduleMeta[],
  userId: number,
  hijriYear: number,
  hijriMonth: number,
  hijriDay: number,
  doneLessons: readonly LessonProgressEntry[],
  nowMs = Date.now(),
): { chapterId: string; lessonId: string; done: boolean } | null {
  const seed = `${userId}:${hijriYear}:${hijriMonth}`
  const h = fnv1a32(seed)
  if (h % 3 === 0) return null

  const startDay = 16 + ((h >>> 2) % 9)
  if (hijriDay < startDay || hijriDay >= startDay + 3) {
    return null
  }

  const nextMonth = (hijriMonth % 12) + 1
  const doneMap = new Map<string, number>()
  for (const entry of doneLessons) {
    const parsed = Date.parse(entry.completedAt)
    doneMap.set(entry.lessonId, Number.isNaN(parsed) ? 0 : parsed)
  }

  const isEligibleLesson = (lessonId: string): boolean => {
    const completedMs = doneMap.get(lessonId)
    if (completedMs === undefined) return true
    return nowMs - completedMs <= SIX_DAYS_MS
  }

  const openMonthCandidates: Array<{ chapterId: string; lessonId: string }> = []
  const otherMonthCandidates: Array<{ chapterId: string; lessonId: string }> = []

  for (const ch of chapters) {
    if (ch.month === null || ch.kind === 'event') continue
    if (ch.month === hijriMonth || ch.month === nextMonth) continue

    const target = ch.month < hijriMonth ? openMonthCandidates : otherMonthCandidates
    for (const lessonId of ch.lessonIds) {
      if (isEligibleLesson(lessonId)) {
        target.push({ chapterId: ch.id, lessonId })
      }
    }
  }

  const candidates = openMonthCandidates.length > 0 ? openMonthCandidates : otherMonthCandidates
  if (candidates.length === 0) return null

  const chosen = candidates[h % candidates.length]!
  return {
    chapterId: chosen.chapterId,
    lessonId: chosen.lessonId,
    done: doneMap.has(chosen.lessonId),
  }
}

export function getEventCard(
  chapters: readonly ChapterScheduleMeta[],
  userId: number,
  hijriYear: number,
  hijriMonth: number,
  hijriDay: number,
  doneLessons: readonly LessonProgressEntry[],
  nowMs = Date.now(),
): EventCard | null {
  const doneSet = new Set(doneLessons.map((d) => d.lessonId))

  // 1. Season: event chapter of this month on its lesson days, or later days while its latest open lesson is not done
  const eventChapter = chapters.find((ch) => ch.kind === 'event' && ch.month === hijriMonth)
  if (eventChapter && eventChapter.days) {
    const openLessons: Array<{ lessonId: string; day: number }> = []
    let todayLessonId: string | null = null

    for (let i = 0; i < eventChapter.lessonIds.length; i++) {
      const lessonId = eventChapter.lessonIds[i]!
      const day = eventChapter.days[i] ?? 1
      if (day <= hijriDay) {
        openLessons.push({ lessonId, day })
      }
      if (day === hijriDay) {
        todayLessonId = lessonId
      }
    }

    if (openLessons.length > 0) {
      const latestOpen = openLessons[openLessons.length - 1]!
      const latestNotDone = !doneSet.has(latestOpen.lessonId)
      const isLessonDay = todayLessonId !== null

      if (isLessonDay || latestNotDone) {
        const primaryId = todayLessonId ?? latestOpen.lessonId
        const catchUpLessonIds = openLessons
          .filter((item) => item.lessonId !== primaryId && !doneSet.has(item.lessonId))
          .map((item) => item.lessonId)
        const primaryDone = doneSet.has(primaryId)

        if (!primaryDone || catchUpLessonIds.length > 0) {
          return {
            kind: 'season',
            chapterId: eventChapter.id,
            lessonId: primaryId,
            catchUpLessonIds,
            done: primaryDone,
          }
        }
      }
    }
  }

  // 2. White Days: 13th to 15th, month chapter's day-13 lesson
  if (hijriDay >= 13 && hijriDay <= 15) {
    const monthChapter = chapters.find((ch) => ch.kind !== 'event' && ch.month === hijriMonth)
    if (monthChapter && monthChapter.days) {
      const idx = monthChapter.days.indexOf(13)
      if (idx !== -1) {
        const lessonId = monthChapter.lessonIds[idx]!
        return {
          kind: 'white_days',
          chapterId: monthChapter.id,
          lessonId,
          done: doneSet.has(lessonId),
        }
      }
    }
  }

  // 3. Surprise: deterministic pick on days 16..24
  const surprise = pickSurpriseLesson(
    chapters,
    userId,
    hijriYear,
    hijriMonth,
    hijriDay,
    doneLessons,
    nowMs,
  )
  if (surprise) {
    return {
      kind: 'surprise',
      chapterId: surprise.chapterId,
      lessonId: surprise.lessonId,
      done: surprise.done,
    }
  }

  return null
}

export function buildLearnSchedule<T extends ChapterScheduleMeta>(
  input: LearnScheduleInput<T>,
): LearnScheduleResult<T> {
  const {
    chapters,
    userId,
    hijriYear,
    hijriMonth,
    hijriDay,
    nowMs = Date.now(),
    doneLessons,
    passedChapters,
    quickReviewDoneToday,
  } = input

  const doneSet = new Set(doneLessons.map((d) => d.lessonId))
  const passedSet = new Set(passedChapters)

  const eventCard = getEventCard(
    chapters,
    userId,
    hijriYear,
    hijriMonth,
    hijriDay,
    doneLessons,
    nowMs,
  )

  const views = chapters.map((ch) => buildChapterView(ch, hijriMonth, hijriDay, doneSet, passedSet))
  const foundations = views.find((v) => v.chapter.month === null)
  const foundationsDone = foundations ? foundations.doneCount === foundations.totalCount : true

  const thisMonth: ChapterScheduleView<T>[] = views.filter((v) => v.chapter.month === hijriMonth)
  if (foundations && !foundationsDone) {
    thisMonth.push(foundations)
  }

  const nextMonthNum = (hijriMonth % 12) + 1
  const nextMonth: ChapterScheduleView<T>[] = views
    .filter((v) => v.chapter.month === nextMonthNum)
    .map((v) => {
      // In month 12, month 1 belongs to the upcoming Hijri year and is shown as locked.
      if (hijriMonth === 12 && v.chapter.month === 1) {
        const lockedStates: Record<string, LessonSlotState> = {}
        for (const id of v.chapter.lessonIds) {
          lockedStates[id] = doneSet.has(id) ? 'done' : 'locked'
        }
        return {
          ...v,
          locked: true,
          opensInMonth: 1,
          lessonStates: lockedStates,
          reviewUnlocked: false,
        }
      }
      return v
    })

  // Calendar order starting from the month after next
  const otherMonthOrder: number[] = []
  for (let offset = 2; offset < 12; offset++) {
    const m = ((hijriMonth - 1 + offset) % 12) + 1
    otherMonthOrder.push(m)
  }

  const otherMonths: ChapterScheduleView<T>[] = []
  for (const m of otherMonthOrder) {
    for (const v of views) {
      if (v.chapter.month === m) {
        otherMonths.push(v)
      }
    }
  }
  if (foundations && foundationsDone) {
    otherMonths.push(foundations)
  }

  const showQuickReview = doneSet.size >= QUICK_REVIEW_MIN_LESSONS && !quickReviewDoneToday

  return {
    eventCard,
    thisMonth,
    showQuickReview,
    nextMonth,
    otherMonths,
  }
}

export function isLessonUnlocked(
  lessonId: string,
  chapters: readonly ChapterScheduleMeta[],
  userId: number,
  hijriYear: number,
  hijriMonth: number,
  hijriDay: number,
  doneLessons: readonly LessonProgressEntry[],
  nowMs = Date.now(),
): boolean {
  for (const ch of chapters) {
    const idx = ch.lessonIds.indexOf(lessonId)
    if (idx !== -1) {
      if (isLessonOpenInChapter(ch, idx, hijriMonth, hijriDay)) {
        return true
      }
      const surprise = pickSurpriseLesson(
        chapters,
        userId,
        hijriYear,
        hijriMonth,
        hijriDay,
        doneLessons,
        nowMs,
      )
      return surprise?.lessonId === lessonId
    }
  }
  return false
}
