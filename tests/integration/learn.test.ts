import { exports } from 'cloudflare:workers'
import { describe, expect, it } from 'vitest'
import type {
  ApiErrorBody,
  ChapterReviewCompleteResponse,
  GradeAnswerResponse,
  GuestAuthResponse,
  LearnProgressResponse,
  QuickReviewStartResponse,
  XpResult,
} from '@shared/types'
import { ANSWERS_BY_QUESTION_ID, LESSON_QUESTIONS } from '../../worker/generated/answers'
import { setupTestDb } from './setup'

async function createAuthedHeaders(): Promise<Record<string, string>> {
  const res = await exports.default.fetch('http://localhost/api/v1/auth/guest', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ lang: 'en', tz: 'UTC' }),
  })
  const guest = (await res.json()) as GuestAuthResponse
  return {
    Authorization: `Bearer ${guest.token}`,
    'Content-Type': 'application/json',
  }
}

async function answerAllCorrect(
  headers: Record<string, string>,
  questionIds: readonly string[],
  wrongFirstIds: Set<string> = new Set(),
): Promise<Array<{ questionId: string; choiceId: string; attempts: number }>> {
  const answers: Array<{ questionId: string; choiceId: string; attempts: number }> = []
  for (const qId of questionIds) {
    const correctId = ANSWERS_BY_QUESTION_ID[qId]!
    if (wrongFirstIds.has(qId)) {
      const wrongId = correctId === 'a' ? 'b' : 'a'
      await exports.default.fetch('http://localhost/api/v1/learn/answer', {
        method: 'POST',
        headers,
        body: JSON.stringify({ questionId: qId, choiceId: wrongId, attempt: 1 }),
      })
      await exports.default.fetch('http://localhost/api/v1/learn/answer', {
        method: 'POST',
        headers,
        body: JSON.stringify({ questionId: qId, choiceId: correctId, attempt: 2 }),
      })
    } else {
      await exports.default.fetch('http://localhost/api/v1/learn/answer', {
        method: 'POST',
        headers,
        body: JSON.stringify({ questionId: qId, choiceId: correctId, attempt: 1 }),
      })
    }
    // Always pass attempts: 1 to prove server ignores spoofed attempts when wrongFirstIds is set
    answers.push({ questionId: qId, choiceId: correctId, attempts: 1 })
  }
  return answers
}

describe('Learn API', () => {
  it('grades answers without leaking correctId on first wrong try', async () => {
    await setupTestDb()
    const headers = await createAuthedHeaders()

    const qId = 'q_f00_moons'
    const correctId = ANSWERS_BY_QUESTION_ID[qId]!
    const wrongId = correctId === 'a' ? 'b' : 'a'

    const try1 = await exports.default.fetch('http://localhost/api/v1/learn/answer', {
      method: 'POST',
      headers,
      body: JSON.stringify({ questionId: qId, choiceId: wrongId, attempt: 1 }),
    })
    expect(try1.status).toBe(200)
    const try1Body = (await try1.json()) as GradeAnswerResponse
    expect(try1Body.correct).toBe(false)
    expect(try1Body.correctId).toBeUndefined()

    const try2 = await exports.default.fetch('http://localhost/api/v1/learn/answer', {
      method: 'POST',
      headers,
      body: JSON.stringify({ questionId: qId, choiceId: wrongId, attempt: 2 }),
    })
    expect(try2.status).toBe(200)
    const try2Body = (await try2.json()) as GradeAnswerResponse
    expect(try2Body.correct).toBe(false)
    expect(try2Body.correctId).toBe(correctId)

    const right = await exports.default.fetch('http://localhost/api/v1/learn/answer', {
      method: 'POST',
      headers,
      body: JSON.stringify({ questionId: qId, choiceId: correctId, attempt: 1 }),
    })
    expect(right.status).toBe(200)
    const rightBody = (await right.json()) as GradeAnswerResponse
    expect(rightBody.correct).toBe(true)
  })

  it('completes lessons once, gives 0 XP on replay, and blocks locked lessons with 403', async () => {
    await setupTestDb()
    const headers = await createAuthedHeaders()

    // Enable Ramadan preview day 5 so e09_d05 is open and e09_d06 is locked
    await exports.default.fetch('http://localhost/api/v1/settings', {
      method: 'PUT',
      headers,
      body: JSON.stringify({ ramadan_preview_day: 5 }),
    })

    const lockedQuestions = LESSON_QUESTIONS['e09_d06']!
    const lockedRes = await exports.default.fetch(
      'http://localhost/api/v1/learn/lessons/e09_d06/complete',
      {
        method: 'POST',
        headers,
        body: JSON.stringify({
          answers: lockedQuestions.map((qId) => ({
            questionId: qId,
            choiceId: ANSWERS_BY_QUESTION_ID[qId]!,
            attempts: 1,
          })),
        }),
      },
    )
    expect(lockedRes.status).toBe(403)
    const lockedErr = (await lockedRes.json()) as ApiErrorBody
    expect(lockedErr.error.code).toBe('lesson_locked')

    // Complete f00_l1 with all right on first try (2 questions -> 10 + 4 + 5 = 19 XP)
    const f00Questions = LESSON_QUESTIONS['f00_l1']!
    const f00Answers = await answerAllCorrect(headers, f00Questions)
    const complete1 = await exports.default.fetch(
      'http://localhost/api/v1/learn/lessons/f00_l1/complete',
      {
        method: 'POST',
        headers,
        body: JSON.stringify({ answers: f00Answers }),
      },
    )
    expect(complete1.status).toBe(200)
    const xp1 = (await complete1.json()) as XpResult
    expect(xp1.xp).toBe(19)
    expect(xp1.xpTotal).toBe(19)

    // Replay gives 0 XP
    const replay = await exports.default.fetch(
      'http://localhost/api/v1/learn/lessons/f00_l1/complete',
      {
        method: 'POST',
        headers,
        body: JSON.stringify({
          answers: f00Questions.map((qId) => ({
            questionId: qId,
            choiceId: ANSWERS_BY_QUESTION_ID[qId]!,
            attempts: 1,
          })),
        }),
      },
    )
    expect(replay.status).toBe(200)
    const xpReplay = (await replay.json()) as XpResult
    expect(xpReplay.xp).toBe(0)
    expect(xpReplay.xpTotal).toBe(19)

    // Progress lists f00_l1
    const progressRes = await exports.default.fetch('http://localhost/api/v1/learn/progress', {
      headers: { Authorization: headers.Authorization! },
    })
    expect(progressRes.status).toBe(200)
    const progress = (await progressRes.json()) as LearnProgressResponse
    expect(progress.doneLessons.map((d) => d.lessonId)).toEqual(['f00_l1'])
  })

  it('prevents duplicate XP on concurrent double submit and accumulates incremental xp_total', async () => {
    const db = await setupTestDb()
    const headers = await createAuthedHeaders()

    // Grant check-in XP first (10 XP)
    const checkinRes = await exports.default.fetch('http://localhost/api/v1/checkin', {
      method: 'POST',
      headers,
      body: JSON.stringify({ habits: ['fajr', 'dhuhr', 'asr', 'maghrib', 'isha'] }),
    })
    expect(checkinRes.status).toBe(200)

    const f00Questions = LESSON_QUESTIONS['f00_l1']!
    const f00Answers = await answerAllCorrect(headers, f00Questions)
    const payload = JSON.stringify({ answers: f00Answers })

    // Fire two concurrent complete calls
    const [resA, resB] = await Promise.all([
      exports.default.fetch('http://localhost/api/v1/learn/lessons/f00_l1/complete', {
        method: 'POST',
        headers,
        body: payload,
      }),
      exports.default.fetch('http://localhost/api/v1/learn/lessons/f00_l1/complete', {
        method: 'POST',
        headers,
        body: payload,
      }),
    ])
    expect(resA.status).toBe(200)
    expect(resB.status).toBe(200)
    const bodyA = (await resA.json()) as XpResult
    const bodyB = (await resB.json()) as XpResult
    expect(bodyA.xp + bodyB.xp).toBe(19)

    const statsRow = await db.prepare('SELECT xp_total FROM user_stats LIMIT 1').first<{
      xp_total: number
    }>()
    expect(statsRow?.xp_total).toBe(29)
  })

  it('supports Quick Review and Chapter Review after required lessons are done', async () => {
    await setupTestDb()
    const headers = await createAuthedHeaders()

    // Under 3 lessons -> 409 not_enough_lessons
    const tooEarly = await exports.default.fetch('http://localhost/api/v1/learn/review/start', {
      method: 'POST',
      headers: { Authorization: headers.Authorization! },
    })
    expect(tooEarly.status).toBe(409)

    // Complete all 3 lessons in f00
    for (const lessonId of ['f00_l1', 'f00_l2', 'f00_l3']) {
      const qIds = LESSON_QUESTIONS[lessonId]!
      const answers = await answerAllCorrect(headers, qIds)
      const res = await exports.default.fetch(
        `http://localhost/api/v1/learn/lessons/${lessonId}/complete`,
        {
          method: 'POST',
          headers,
          body: JSON.stringify({ answers }),
        },
      )
      expect(res.status).toBe(200)
    }

    // Start Quick Review
    const qrStart = await exports.default.fetch('http://localhost/api/v1/learn/review/start', {
      method: 'POST',
      headers: { Authorization: headers.Authorization! },
    })
    expect(qrStart.status).toBe(200)
    const qr = (await qrStart.json()) as QuickReviewStartResponse
    expect(qr.questionIds.length).toBe(5)
    expect(JSON.stringify(qr)).not.toContain('correctId')

    // Complete Quick Review (4 right on first try -> 20 XP; 5th fails first try)
    const fifthId = qr.questionIds[4]!
    await answerAllCorrect(headers, qr.questionIds.slice(0, 4))
    await exports.default.fetch('http://localhost/api/v1/learn/answer', {
      method: 'POST',
      headers,
      body: JSON.stringify({ questionId: fifthId, choiceId: 'wrong', attempt: 1 }),
    })
    const qrDone = await exports.default.fetch('http://localhost/api/v1/learn/review/complete', {
      method: 'POST',
      headers,
      body: JSON.stringify({
        answers: qr.questionIds.map((qId, idx) => ({
          questionId: qId,
          choiceId: idx < 4 ? ANSWERS_BY_QUESTION_ID[qId]! : 'wrong',
          attempts: 1,
        })),
      }),
    })
    expect(qrDone.status).toBe(200)
    const qrXp = (await qrDone.json()) as XpResult
    expect(qrXp.xp).toBe(20)

    // Second Quick Review today -> 409 already_reviewed_today
    const qrDup = await exports.default.fetch('http://localhost/api/v1/learn/review/start', {
      method: 'POST',
      headers: { Authorization: headers.Authorization! },
    })
    expect(qrDup.status).toBe(409)

    // Chapter review for f00 (8 questions, pass ratio 0.7 -> 6 required)
    const f00ReviewIds = [
      'q_f00_moons',
      'q_f00_hijra',
      'q_f00_friday',
      'q_f00_salawat_tf',
      'q_weekly_fast',
      'q_f00_ontime',
      'q_f00_twelve',
      'q_f00_duha_tf',
    ]

    await answerAllCorrect(headers, f00ReviewIds.slice(0, 5))
    for (const wrongId of f00ReviewIds.slice(5)) {
      await exports.default.fetch('http://localhost/api/v1/learn/answer', {
        method: 'POST',
        headers,
        body: JSON.stringify({ questionId: wrongId, choiceId: 'wrong', attempt: 2 }),
      })
    }
    const failReview = await exports.default.fetch(
      'http://localhost/api/v1/learn/chapters/f00/review/complete',
      {
        method: 'POST',
        headers,
        body: JSON.stringify({
          answers: f00ReviewIds.map((qId, idx) => ({
            questionId: qId,
            choiceId: idx < 5 ? ANSWERS_BY_QUESTION_ID[qId]! : 'wrong',
            attempts: 1,
          })),
        }),
      },
    )
    expect(failReview.status).toBe(200)
    const failBody = (await failReview.json()) as ChapterReviewCompleteResponse
    expect(failBody.passed).toBe(false)
    expect(failBody.xp).toBe(0)

    const passAnswers = await answerAllCorrect(headers, f00ReviewIds)
    const passReview = await exports.default.fetch(
      'http://localhost/api/v1/learn/chapters/f00/review/complete',
      {
        method: 'POST',
        headers,
        body: JSON.stringify({ answers: passAnswers }),
      },
    )
    expect(passReview.status).toBe(200)
    const passBody = (await passReview.json()) as ChapterReviewCompleteResponse
    expect(passBody.passed).toBe(true)
    expect(passBody.xp).toBe(40)
  })

  it('ignores client-spoofed attempts: 1 when /learn/answer failed first or was skipped', async () => {
    await setupTestDb()

    // Case A: First try on question 0 is wrong, second is right; client spoofs attempts: 1 -> only 1 first-try credit (10 + 2 = 12 XP, no perfect bonus)
    const headersA = await createAuthedHeaders()
    const f00Questions = LESSON_QUESTIONS['f00_l1']!
    const spoofedAfterRetry = await answerAllCorrect(
      headersA,
      f00Questions,
      new Set([f00Questions[0]!]),
    )
    const resA = await exports.default.fetch(
      'http://localhost/api/v1/learn/lessons/f00_l1/complete',
      {
        method: 'POST',
        headers: headersA,
        body: JSON.stringify({ answers: spoofedAfterRetry }),
      },
    )
    expect(resA.status).toBe(200)
    const xpA = (await resA.json()) as XpResult
    expect(xpA.xp).toBe(12)

    // Case B: Skipping /learn/answer altogether with spoofed attempts: 1 -> 0 first-try XP (base 10 XP only)
    const headersB = await createAuthedHeaders()
    const resB = await exports.default.fetch(
      'http://localhost/api/v1/learn/lessons/f00_l1/complete',
      {
        method: 'POST',
        headers: headersB,
        body: JSON.stringify({
          answers: f00Questions.map((qId) => ({
            questionId: qId,
            choiceId: ANSWERS_BY_QUESTION_ID[qId]!,
            attempts: 1,
          })),
        }),
      },
    )
    expect(resB.status).toBe(200)
    const xpB = (await resB.json()) as XpResult
    expect(xpB.xp).toBe(10)
  })
})
