import { Hono } from 'hono'
import * as v from 'valibot'
import { QUICK_REVIEW_MIN_LESSONS, QUICK_REVIEW_QUESTION_COUNT } from '@shared/constants'
import {
  ASK_APP_DAILY_LIMIT,
  ASK_DAILY_LIMIT,
  ASK_MAX_CHARS,
  ASK_MIN_CHARS,
  askPlanPrompt,
  parseAskPlan,
} from '@shared/learnAsk'
import { fnv1a32, isChapterOpen, isLessonUnlocked } from '@shared/learnSchedule'
import type {
  ChapterReviewCompleteResponse,
  GradeAnswerResponse,
  Lang,
  LearnAskResponse,
  LearnMoreResponse,
  LearnProgressResponse,
  QuickReviewStartResponse,
  XpResult,
} from '@shared/types'
import { computeChapterReviewXp, computeLessonXp, computeQuickReviewXp } from '@shared/xp'
import { requireAuth } from '../auth/middleware'
import { getUserBundle, mapStatsRow } from '../db/users'
import { getDayLog, grantXpBatch, resolveUserDates, settleUserStreak } from '../db/xp'
import type { WorkerEnv } from '../env'
import {
  ANSWERS_BY_QUESTION_ID,
  CHAPTERS_META,
  CONTENT_VERSION,
  LEARN_MORE_IDS,
  LESSON_QUESTIONS,
  QUESTION_TO_CHAPTER,
  REVIEW_PASS_RATIO,
} from '../generated/answers'
import { AppError } from '../lib/errors'
import { rateLimitMiddleware } from '../lib/rateLimit'
import { parseJsonBody } from '../lib/validate'
import { completeWithAi, summarizePassagesWithAi } from '../services/ai'
import { fetchLearnMorePassages, searchQafPassages } from '../services/qaf'

const AnswerSchema = v.object({
  questionId: v.pipe(v.string(), v.minLength(1)),
  choiceId: v.pipe(v.string(), v.minLength(1)),
  attempt: v.optional(v.pipe(v.number(), v.integer(), v.minValue(1), v.maxValue(10)), 1),
})

const ANSWER_RECORD_TTL_SECONDS = 86_400

interface AnswerRecord {
  firstCorrect: boolean
}

function answerKvKey(userId: number, questionId: string): string {
  return `ans:${userId}:${questionId}`
}

async function countServerFirstTryCorrect(
  kv: KVNamespace,
  userId: number,
  questionIds: readonly string[],
  submittedAnswers: Array<{ questionId: string; choiceId: string }>,
): Promise<number> {
  const answerMap = new Map(submittedAnswers.map((a) => [a.questionId, a]))
  for (const qId of questionIds) {
    if (!answerMap.has(qId)) {
      throw new AppError(400, 'validation_error', `Missing answer for question ${qId}`)
    }
  }

  const records = await Promise.all(
    questionIds.map((qId) => kv.get<AnswerRecord>(answerKvKey(userId, qId), 'json')),
  )

  let firstTryCorrect = 0
  for (let i = 0; i < questionIds.length; i++) {
    const qId = questionIds[i]!
    const submitted = answerMap.get(qId)!
    const record = records[i]
    if (submitted.choiceId === ANSWERS_BY_QUESTION_ID[qId] && record?.firstCorrect === true) {
      firstTryCorrect++
    }
  }
  return firstTryCorrect
}

async function clearAnswerRecords(
  kv: KVNamespace,
  userId: number,
  questionIds: readonly string[],
): Promise<void> {
  await Promise.all(questionIds.map((qId) => kv.delete(answerKvKey(userId, qId))))
}

const SubmittedAnswerSchema = v.object({
  questionId: v.pipe(v.string(), v.minLength(1)),
  choiceId: v.pipe(v.string(), v.minLength(1)),
  attempts: v.optional(v.pipe(v.number(), v.integer(), v.minValue(1), v.maxValue(10)), 1),
})

const CompleteAnswersSchema = v.object({
  answers: v.array(SubmittedAnswerSchema),
})

interface LessonProgressRow {
  lesson_id: string
  completed_at: string
  xp: number
  perfect: number
}

interface ChapterProgressRow {
  chapter_id: string
  review_passed_at: string
}

function isQuickReviewDone(flagsJson: string | null | undefined): boolean {
  if (!flagsJson) return false
  try {
    const parsed = JSON.parse(flagsJson) as { review_done?: unknown }
    return parsed.review_done === true
  } catch {
    return false
  }
}

function buildQuickReviewQuestionIds(
  doneLessonIds: string[],
  userId: number,
  localDate: string,
): string[] {
  const pool: string[] = []
  const seen = new Set<string>()
  for (const lessonId of doneLessonIds) {
    const qIds = LESSON_QUESTIONS[lessonId] ?? []
    for (const qId of qIds) {
      if (!seen.has(qId)) {
        seen.add(qId)
        pool.push(qId)
      }
    }
  }

  // Deterministic Fisher-Yates shuffle using FNV-1a seed
  const sorted = [...pool].sort()
  let seed = fnv1a32(`${userId}:${localDate}:quick_review`)
  for (let i = sorted.length - 1; i > 0; i--) {
    seed = fnv1a32(`${seed}:${i}`)
    const j = seed % (i + 1)
    const tmp = sorted[i]!
    sorted[i] = sorted[j]!
    sorted[j] = tmp
  }

  return sorted.slice(0, QUICK_REVIEW_QUESTION_COUNT)
}

function isUniqueConstraintError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err)
  return msg.includes('UNIQUE constraint') || msg.includes('SQLITE_CONSTRAINT')
}

function buildReplayResult(
  statsRow: Parameters<typeof mapStatsRow>[0],
  dayLog: Awaited<ReturnType<typeof getDayLog>>,
  dailyGoal: ReturnType<typeof resolveUserDates>['settings']['dailyGoal'],
): XpResult {
  const stats = mapStatsRow(statsRow)
  return {
    xp: 0,
    leagueXp: 0,
    breakdown: [],
    xpTotal: stats.xpTotal,
    level: stats.level,
    levelUp: false,
    today: {
      xp: dayLog?.xp ?? 0,
      goal: dailyGoal,
      status: dayLog?.status ?? 'open',
    },
    streak: {
      current: stats.streakCurrent,
      best: stats.streakBest,
      event: null,
      milestone: null,
      freezeEarned: false,
    },
    badges: [],
  }
}

export const learnRoutes = new Hono<WorkerEnv>()

const authGuard = requireAuth()
const defaultRateLimit = rateLimitMiddleware({
  bucket: 'api_default',
  limit: 60,
  windowSeconds: 60,
})
const gradeRateLimit = rateLimitMiddleware({
  bucket: 'learn_grade',
  limit: 30,
  windowSeconds: 60,
})

learnRoutes.use('/learn/progress', authGuard, defaultRateLimit)
learnRoutes.use('/learn/answer', authGuard, defaultRateLimit)
learnRoutes.use('/learn/lessons/*', authGuard, gradeRateLimit)
learnRoutes.use('/learn/review/*', authGuard, gradeRateLimit)
learnRoutes.use('/learn/chapters/*', authGuard, gradeRateLimit)
learnRoutes.use('/learn/more/*', authGuard, defaultRateLimit)
learnRoutes.use(
  '/learn/ask',
  authGuard,
  rateLimitMiddleware({ bucket: 'learn_ask', limit: 6, windowSeconds: 60 }),
)

learnRoutes.get('/learn/progress', async (c) => {
  const authUser = c.get('user')!
  const bundle = await getUserBundle(c.env.DB, authUser.id)
  if (!bundle) {
    throw new AppError(401, 'unauthorized', 'Account not found')
  }

  const { dates } = resolveUserDates(c.env, bundle.user.tz, bundle.settings)
  const [lessonsRes, chaptersRes, dayLog] = await Promise.all([
    c.env.DB.prepare(
      'SELECT lesson_id, completed_at, xp, perfect FROM lesson_progress WHERE user_id = ?1',
    )
      .bind(authUser.id)
      .all<LessonProgressRow>(),
    c.env.DB.prepare(
      'SELECT chapter_id, review_passed_at FROM chapter_progress WHERE user_id = ?1 AND review_passed_at IS NOT NULL',
    )
      .bind(authUser.id)
      .all<ChapterProgressRow>(),
    getDayLog(c.env.DB, authUser.id, dates.localDate),
  ])

  const body: LearnProgressResponse = {
    doneLessons: lessonsRes.results.map((r) => ({
      lessonId: r.lesson_id,
      completedAt: r.completed_at,
      xp: r.xp,
      perfect: r.perfect === 1,
    })),
    passedChapters: chaptersRes.results.map((r) => ({
      chapterId: r.chapter_id,
      reviewPassedAt: r.review_passed_at,
    })),
    quickReviewDoneToday: isQuickReviewDone(dayLog?.flags),
  }

  return c.json(body)
})

learnRoutes.post('/learn/answer', async (c) => {
  const authUser = c.get('user')!
  const body = await parseJsonBody(c, AnswerSchema)
  const correctId = ANSWERS_BY_QUESTION_ID[body.questionId]
  if (!correctId) {
    throw new AppError(404, 'question_not_found', 'Question not found')
  }

  const correct = body.choiceId === correctId
  const kvKey = answerKvKey(authUser.id, body.questionId)
  const existing = await c.env.KV.get<AnswerRecord>(kvKey, 'json')
  if (!existing) {
    await c.env.KV.put(kvKey, JSON.stringify({ firstCorrect: correct } satisfies AnswerRecord), {
      expirationTtl: ANSWER_RECORD_TTL_SECONDS,
    })
  }

  const response: GradeAnswerResponse =
    correct || body.attempt >= 2 ? { correct, correctId } : { correct }

  return c.json(response)
})

learnRoutes.post('/learn/lessons/:id/complete', async (c) => {
  const authUser = c.get('user')!
  const lessonId = c.req.param('id')
  const expectedQuestions = LESSON_QUESTIONS[lessonId]
  if (!expectedQuestions) {
    throw new AppError(404, 'lesson_not_found', 'Lesson not found')
  }

  const body = await parseJsonBody(c, CompleteAnswersSchema)

  const bundle = await getUserBundle(c.env.DB, authUser.id)
  if (!bundle) {
    throw new AppError(401, 'unauthorized', 'Account not found')
  }

  const { dates, hijriPeriod, settings } = resolveUserDates(c.env, bundle.user.tz, bundle.settings)

  const settled = await settleUserStreak(
    c.env.DB,
    authUser.id,
    bundle.stats,
    settings.dailyGoal,
    dates.localDate,
    hijriPeriod,
  )

  const doneRows = await c.env.DB.prepare(
    'SELECT lesson_id, completed_at FROM lesson_progress WHERE user_id = ?1',
  )
    .bind(authUser.id)
    .all<{ lesson_id: string; completed_at: string }>()

  const doneLessons = doneRows.results.map((r) => ({
    lessonId: r.lesson_id,
    completedAt: r.completed_at,
  }))

  const unlocked = isLessonUnlocked(
    lessonId,
    CHAPTERS_META,
    authUser.id,
    dates.hijri.year,
    dates.hijri.month,
    dates.hijri.day,
    doneLessons,
  )
  if (!unlocked) {
    throw new AppError(403, 'lesson_locked', 'This lesson is not open yet')
  }

  const alreadyCompleted = doneLessons.some((d) => d.lessonId === lessonId)
  const dayLog = await getDayLog(c.env.DB, authUser.id, dates.localDate)

  if (alreadyCompleted) {
    return c.json(buildReplayResult(settled.statsRow, dayLog, settings.dailyGoal))
  }

  const firstTryCorrect = await countServerFirstTryCorrect(
    c.env.KV,
    authUser.id,
    expectedQuestions,
    body.answers,
  )

  const xpCalc = computeLessonXp(firstTryCorrect, expectedQuestions.length, false)
  const nowIso = new Date().toISOString()

  const insertLessonStmt = c.env.DB.prepare(
    `INSERT INTO lesson_progress (user_id, lesson_id, completed_at, xp, perfect)
     VALUES (?1, ?2, ?3, ?4, ?5)`,
  ).bind(authUser.id, lessonId, nowIso, xpCalc.xp, xpCalc.perfect ? 1 : 0)

  try {
    const result = await grantXpBatch(c.env.DB, {
      userId: authUser.id,
      statsRow: settled.statsRow,
      dailyGoal: settings.dailyGoal,
      todayLocalDate: dates.localDate,
      learningDone: true,
      dayLog,
      earnedXp: xpCalc.xp,
      breakdown: xpCalc.breakdown,
      extraStatements: [insertLessonStmt],
    })
    await clearAnswerRecords(c.env.KV, authUser.id, expectedQuestions)
    return c.json(result)
  } catch (err) {
    if (isUniqueConstraintError(err)) {
      const [latestBundle, latestDayLog] = await Promise.all([
        getUserBundle(c.env.DB, authUser.id),
        getDayLog(c.env.DB, authUser.id, dates.localDate),
      ])
      return c.json(
        buildReplayResult(
          latestBundle?.stats ?? settled.statsRow,
          latestDayLog ?? dayLog,
          settings.dailyGoal,
        ),
      )
    }
    throw err
  }
})

learnRoutes.post('/learn/review/start', async (c) => {
  const authUser = c.get('user')!
  const bundle = await getUserBundle(c.env.DB, authUser.id)
  if (!bundle) {
    throw new AppError(401, 'unauthorized', 'Account not found')
  }

  const { dates } = resolveUserDates(c.env, bundle.user.tz, bundle.settings)

  const [doneRows, dayLog] = await Promise.all([
    c.env.DB.prepare('SELECT lesson_id FROM lesson_progress WHERE user_id = ?1')
      .bind(authUser.id)
      .all<{ lesson_id: string }>(),
    getDayLog(c.env.DB, authUser.id, dates.localDate),
  ])

  if (doneRows.results.length < QUICK_REVIEW_MIN_LESSONS) {
    throw new AppError(409, 'not_enough_lessons', 'Complete at least 3 lessons first')
  }
  if (isQuickReviewDone(dayLog?.flags)) {
    throw new AppError(409, 'already_reviewed_today', 'Quick Review already completed today')
  }

  const questionIds = buildQuickReviewQuestionIds(
    doneRows.results.map((r) => r.lesson_id),
    authUser.id,
    dates.localDate,
  )
  const chapterByQuestion: Record<string, string> = {}
  for (const qId of questionIds) {
    const ch = QUESTION_TO_CHAPTER[qId]
    if (ch) chapterByQuestion[qId] = ch
  }

  const res: QuickReviewStartResponse = {
    questionIds,
    chapterByQuestion,
  }
  return c.json(res)
})

learnRoutes.post('/learn/review/complete', async (c) => {
  const authUser = c.get('user')!
  const body = await parseJsonBody(c, CompleteAnswersSchema)

  const bundle = await getUserBundle(c.env.DB, authUser.id)
  if (!bundle) {
    throw new AppError(401, 'unauthorized', 'Account not found')
  }

  const { dates, hijriPeriod, settings } = resolveUserDates(c.env, bundle.user.tz, bundle.settings)

  const settled = await settleUserStreak(
    c.env.DB,
    authUser.id,
    bundle.stats,
    settings.dailyGoal,
    dates.localDate,
    hijriPeriod,
  )

  const doneRows = await c.env.DB.prepare(
    'SELECT lesson_id FROM lesson_progress WHERE user_id = ?1',
  )
    .bind(authUser.id)
    .all<{ lesson_id: string }>()

  if (doneRows.results.length < QUICK_REVIEW_MIN_LESSONS) {
    throw new AppError(409, 'not_enough_lessons', 'Complete at least 3 lessons first')
  }

  const expectedIds = buildQuickReviewQuestionIds(
    doneRows.results.map((r) => r.lesson_id),
    authUser.id,
    dates.localDate,
  )

  const correctCount = await countServerFirstTryCorrect(
    c.env.KV,
    authUser.id,
    expectedIds,
    body.answers,
  )

  // Atomic claim so double-tap cannot grant Quick Review XP twice today
  const claim = await c.env.DB.prepare(
    `INSERT INTO day_log (user_id, local_date, xp, league_xp, status, flags)
     VALUES (?1, ?2, 0, 0, 'open', '{"review_done":true}')
     ON CONFLICT(user_id, local_date) DO UPDATE SET
       flags = json_set(COALESCE(day_log.flags, '{}'), '$.review_done', json('true'))
     WHERE json_extract(COALESCE(day_log.flags, '{}'), '$.review_done') IS NOT 1`,
  )
    .bind(authUser.id, dates.localDate)
    .run()

  if ((claim.meta?.changes ?? 0) === 0) {
    throw new AppError(409, 'already_reviewed_today', 'Quick Review already completed today')
  }

  const dayLog = await getDayLog(c.env.DB, authUser.id, dates.localDate)
  const xpCalc = computeQuickReviewXp(correctCount)

  const result = await grantXpBatch(c.env.DB, {
    userId: authUser.id,
    statsRow: settled.statsRow,
    dailyGoal: settings.dailyGoal,
    todayLocalDate: dates.localDate,
    learningDone: true,
    dayLog,
    earnedXp: xpCalc.xp,
    breakdown: xpCalc.breakdown,
  })
  await clearAnswerRecords(c.env.KV, authUser.id, expectedIds)

  return c.json(result)
})

learnRoutes.post('/learn/chapters/:id/review/complete', async (c) => {
  const authUser = c.get('user')!
  const chapterId = c.req.param('id')
  const chapter = CHAPTERS_META.find((ch) => ch.id === chapterId)
  if (!chapter) {
    throw new AppError(404, 'chapter_not_found', 'Chapter not found')
  }

  const body = await parseJsonBody(c, CompleteAnswersSchema)

  const bundle = await getUserBundle(c.env.DB, authUser.id)
  if (!bundle) {
    throw new AppError(401, 'unauthorized', 'Account not found')
  }

  const { dates, hijriPeriod, settings } = resolveUserDates(c.env, bundle.user.tz, bundle.settings)

  const settled = await settleUserStreak(
    c.env.DB,
    authUser.id,
    bundle.stats,
    settings.dailyGoal,
    dates.localDate,
    hijriPeriod,
  )

  if (!isChapterOpen(chapter, dates.hijri.month)) {
    throw new AppError(403, 'chapter_locked', 'This chapter is not open yet')
  }

  const doneRows = await c.env.DB.prepare(
    'SELECT lesson_id FROM lesson_progress WHERE user_id = ?1',
  )
    .bind(authUser.id)
    .all<{ lesson_id: string }>()
  const doneSet = new Set(doneRows.results.map((r) => r.lesson_id))

  if (!chapter.lessonIds.every((id) => doneSet.has(id))) {
    throw new AppError(403, 'chapter_locked', 'Complete all lessons in this chapter first')
  }

  const correctCount = await countServerFirstTryCorrect(
    c.env.KV,
    authUser.id,
    chapter.reviewQuestionIds,
    body.answers,
  )

  const calc = computeChapterReviewXp(
    correctCount,
    chapter.reviewQuestionIds.length,
    false,
    REVIEW_PASS_RATIO,
  )

  let xpAwarded = 0
  let xpResult: XpResult | null = null

  if (calc.passed) {
    const nowIso = new Date().toISOString()
    const inserted = await c.env.DB.prepare(
      `INSERT OR IGNORE INTO chapter_progress (user_id, chapter_id, review_passed_at)
       VALUES (?1, ?2, ?3)`,
    )
      .bind(authUser.id, chapterId, nowIso)
      .run()

    if ((inserted.meta?.changes ?? 0) === 1) {
      xpAwarded = calc.xp
      const dayLog = await getDayLog(c.env.DB, authUser.id, dates.localDate)
      xpResult = await grantXpBatch(c.env.DB, {
        userId: authUser.id,
        statsRow: settled.statsRow,
        dailyGoal: settings.dailyGoal,
        todayLocalDate: dates.localDate,
        learningDone: true,
        dayLog,
        earnedXp: calc.xp,
        breakdown: calc.breakdown,
      })
    }
  }
  await clearAnswerRecords(c.env.KV, authUser.id, chapter.reviewQuestionIds)

  const response: ChapterReviewCompleteResponse = {
    passed: calc.passed,
    correct: correctCount,
    total: chapter.reviewQuestionIds.length,
    required: calc.required,
    xp: xpAwarded,
    xpResult,
  }
  return c.json(response)
})

const LEARN_MORE_CACHE_TTL_SECONDS = 2_592_000 // 30 days

learnRoutes.get('/learn/more/:questionId', async (c) => {
  if (!c.env.QAF_API_KEY) {
    throw new AppError(503, 'learn_more_off', 'Learn more is not configured.')
  }

  const questionId = c.req.param('questionId')
  const passageIds = LEARN_MORE_IDS[questionId]
  if (!passageIds || passageIds.length === 0) {
    throw new AppError(404, 'question_not_found', 'No source passages for this question.')
  }

  const authUser = c.get('user')!
  const rawLang = c.req.query('lang')
  const lang: Lang =
    rawLang === 'en' || rawLang === 'am' || rawLang === 'ar' ? rawLang : authUser.lang

  const cacheKey = `lm:${questionId}:${lang}:${CONTENT_VERSION}`
  const cached = await c.env.KV.get<Omit<LearnMoreResponse, 'cached'>>(cacheKey, 'json')
  if (cached) {
    const res: LearnMoreResponse = {
      summary: cached.summary,
      passages: cached.passages,
      cached: true,
    }
    return c.json(res)
  }

  const passages = await fetchLearnMorePassages(
    c.env.QAF_API_KEY,
    passageIds,
    lang,
    c.req.query('q'),
  )
  if (passages.length === 0) {
    throw new AppError(503, 'learn_more_unavailable', 'Could not load source passages.')
  }

  const summary = await summarizePassagesWithAi(c.env.AI, passages, lang)
  if (summary !== null) {
    await c.env.KV.put(cacheKey, JSON.stringify({ summary, passages }), {
      expirationTtl: LEARN_MORE_CACHE_TTL_SECONDS,
    })
  }

  const res: LearnMoreResponse = {
    summary,
    passages,
    cached: false,
  }
  return c.json(res)
})

const AskSchema = v.object({
  questionId: v.pipe(v.string(), v.minLength(1), v.maxLength(64)),
  question: v.pipe(v.string(), v.trim(), v.minLength(ASK_MIN_CHARS), v.maxLength(ASK_MAX_CHARS)),
  lang: v.optional(v.picklist(['en', 'am', 'ar'])),
})

learnRoutes.post('/learn/ask', async (c) => {
  if (!c.env.QAF_API_KEY) {
    throw new AppError(503, 'learn_more_off', 'Learn more is not configured.')
  }
  const authUser = c.get('user')!
  const body = await parseJsonBody(c, AskSchema)
  if (!ANSWERS_BY_QUESTION_ID[body.questionId]) {
    throw new AppError(404, 'question_not_found', 'Question not found')
  }
  const lang: Lang = body.lang ?? authUser.lang

  const bundle = await getUserBundle(c.env.DB, authUser.id)
  if (!bundle) throw new AppError(401, 'unauthorized', 'Account not found')
  const day = resolveUserDates(c.env, bundle.user.tz, bundle.settings).dates.localDate
  const appDay = new Date().toISOString().slice(0, 10)
  const usage = await c.env.DB.prepare(
    'SELECT user_id, count FROM ai_usage WHERE (user_id = ?1 AND day = ?2) OR (user_id = 0 AND day = ?3)',
  )
    .bind(authUser.id, day, appDay)
    .all<{ user_id: number; count: number }>()
  const used = usage.results.find((r) => r.user_id === authUser.id)?.count ?? 0
  const appUsed = usage.results.find((r) => r.user_id === 0)?.count ?? 0
  if (used >= ASK_DAILY_LIMIT) throw new AppError(429, 'ask_limit', 'No questions left today')
  if (appUsed >= ASK_APP_DAILY_LIMIT)
    throw new AppError(429, 'ask_busy', 'Questions are paused until tomorrow')
  const upsert =
    'INSERT INTO ai_usage (user_id, day, count) VALUES (?1, ?2, 1) ON CONFLICT(user_id, day) DO UPDATE SET count = count + 1'
  await c.env.DB.batch([
    c.env.DB.prepare(upsert).bind(authUser.id, day),
    c.env.DB.prepare(upsert).bind(0, appDay),
  ])
  const left = ASK_DAILY_LIMIT - used - 1

  const plan = parseAskPlan(
    await completeWithAi(c.env.AI, askPlanPrompt(), body.question),
    body.question,
  )
  if (plan.kind !== 'question') {
    const declined: LearnAskResponse = { kind: plan.kind, summary: null, passages: [], left }
    return c.json(declined)
  }
  const passages = await searchQafPassages(
    c.env.QAF_API_KEY,
    plan.query,
    lang === 'ar' ? 'ar' : 'en',
  )
  const summary =
    passages.length > 0 ? await summarizePassagesWithAi(c.env.AI, passages, lang) : null
  const res: LearnAskResponse = {
    kind: passages.length > 0 ? 'answer' : 'none',
    summary,
    passages,
    left,
  }
  return c.json(res)
})
