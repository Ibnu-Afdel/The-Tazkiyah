import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import * as v from 'valibot'
import {
  AnswersFileSchema,
  ChaptersFileSchema,
  LearnMoreFileSchema,
  LessonFileSchema,
  QuestionsFileSchema,
  QuranIndexSchema,
  QuranListenTimingsSchema,
  QuranRecitersSchema,
  QuranSurahFileSchema,
  JourneysFileSchema,
  QuranWordsFileSchema,
  RecitationsFileSchema,
  VersionSchema,
  type ChapterMeta,
  type ChaptersFile,
} from '../shared/contentSchema.ts'
import { JOURNEYS } from '../shared/journeys.ts'
import { isValidPassage } from '../shared/recitations.ts'

const LANGS = ['en', 'am', 'ar'] as const

export interface BuildContentOptions {
  contentDir: string
  publicOutDir?: string
  workerGeneratedFile?: string
  checkOnly?: boolean
  validateQuran?: boolean
}

export interface BuildContentResult {
  version: string
  chapterCount: number
  lessonCount: number
  questionCount: number
}

function readJson<T>(filePath: string, schema: v.BaseSchema<unknown, T, v.BaseIssue<unknown>>): T {
  if (!existsSync(filePath)) {
    throw new Error(`Missing content file: ${filePath}`)
  }
  const raw = JSON.parse(readFileSync(filePath, 'utf8')) as unknown
  const parsed = v.safeParse(schema, raw)
  if (!parsed.success) {
    const issue = parsed.issues[0]
    const pathStr = issue?.path?.map((p) => String(p.key)).join('.') ?? ''
    throw new Error(`Invalid content in ${filePath} (${pathStr}): ${issue?.message}`)
  }
  return parsed.output
}

export function validateAndBuildContent(options: BuildContentOptions): BuildContentResult {
  const { contentDir } = options
  const versionObj = readJson(join(contentDir, 'version.json'), VersionSchema)
  const answers = readJson(join(contentDir, 'learn', 'keys', 'answers.json'), AnswersFileSchema)
  const learnMore = readJson(
    join(contentDir, 'learn', 'sources', 'learn_more.json'),
    LearnMoreFileSchema,
  )

  const chaptersByLang = new Map<string, ChaptersFile>()
  for (const lang of LANGS) {
    chaptersByLang.set(
      lang,
      readJson(join(contentDir, 'learn', lang, 'chapters.json'), ChaptersFileSchema),
    )
  }

  const enChapters = chaptersByLang.get('en')!
  const enChapterIds = enChapters.chapters.map((c) => c.id)

  for (const lang of ['am', 'ar'] as const) {
    const other = chaptersByLang.get(lang)!
    if (other.reviewPassRatio !== enChapters.reviewPassRatio) {
      throw new Error(`reviewPassRatio mismatch in ${lang}/chapters.json`)
    }
    const otherIds = other.chapters.map((c) => c.id)
    if (JSON.stringify(otherIds) !== JSON.stringify(enChapterIds)) {
      throw new Error(`Chapter ids mismatch in ${lang}/chapters.json`)
    }
    for (let i = 0; i < enChapters.chapters.length; i++) {
      const a = enChapters.chapters[i]!
      const b = other.chapters[i]!
      if (
        a.month !== b.month ||
        a.kind !== b.kind ||
        JSON.stringify(a.lessonIds) !== JSON.stringify(b.lessonIds) ||
        JSON.stringify(a.days ?? null) !== JSON.stringify(b.days ?? null) ||
        JSON.stringify(a.reviewQuestionIds) !== JSON.stringify(b.reviewQuestionIds)
      ) {
        throw new Error(`Chapter metadata mismatch for "${a.id}" in ${lang}/chapters.json`)
      }
    }
  }

  const questionToChapter: Record<string, string> = {}
  const lessonQuestions: Record<string, string[]> = {}
  const lessonTitlesByLang: Record<string, Record<string, string>> = {
    en: {},
    am: {},
    ar: {},
  }
  const allQuestionIds = new Set<string>()
  let lessonCount = 0

  for (const chapter of enChapters.chapters) {
    if (chapter.days && chapter.days.length !== chapter.lessonIds.length) {
      throw new Error(`Chapter "${chapter.id}" days length does not match lessonIds length`)
    }

    const chapterQuestionsByLang = new Map<
      string,
      Map<string, { type: string; optionIds: string[] }>
    >()
    for (const lang of LANGS) {
      const qList = readJson(
        join(contentDir, 'learn', lang, 'questions', `${chapter.id}.json`),
        QuestionsFileSchema,
      )
      const map = new Map<string, { type: string; optionIds: string[] }>()
      for (const q of qList) {
        if (map.has(q.id)) {
          throw new Error(`Duplicate question "${q.id}" in ${lang}/questions/${chapter.id}.json`)
        }
        map.set(q.id, { type: q.type, optionIds: q.options.map((o) => o.id) })
      }
      chapterQuestionsByLang.set(lang, map)
    }

    const enQMap = chapterQuestionsByLang.get('en')!
    for (const [qId, qInfo] of enQMap.entries()) {
      if (allQuestionIds.has(qId)) {
        throw new Error(`Duplicate question id "${qId}" across chapters`)
      }
      allQuestionIds.add(qId)
      questionToChapter[qId] = chapter.id

      for (const lang of ['am', 'ar'] as const) {
        const otherInfo = chapterQuestionsByLang.get(lang)!.get(qId)
        if (!otherInfo) {
          throw new Error(`Missing question "${qId}" in ${lang}/questions/${chapter.id}.json`)
        }
        if (
          otherInfo.type !== qInfo.type ||
          JSON.stringify(otherInfo.optionIds) !== JSON.stringify(qInfo.optionIds)
        ) {
          throw new Error(
            `Question "${qId}" structure mismatch in ${lang}/questions/${chapter.id}.json`,
          )
        }
      }

      const answerId = answers[qId]
      if (!answerId) {
        throw new Error(`Missing answer key for question "${qId}" in answers.json`)
      }
      if (!qInfo.optionIds.includes(answerId)) {
        throw new Error(
          `Answer key "${answerId}" for "${qId}" is not one of its option ids (${qInfo.optionIds.join(', ')})`,
        )
      }

      const passages = learnMore[qId]
      if (!passages || passages.length === 0) {
        throw new Error(`Missing learn_more entry for question "${qId}"`)
      }
    }

    for (const lang of ['am', 'ar'] as const) {
      for (const qId of chapterQuestionsByLang.get(lang)!.keys()) {
        if (!enQMap.has(qId)) {
          throw new Error(`Extra question "${qId}" in ${lang}/questions/${chapter.id}.json`)
        }
      }
    }

    for (const reviewQId of chapter.reviewQuestionIds) {
      if (!enQMap.has(reviewQId)) {
        throw new Error(
          `Review question "${reviewQId}" in chapter "${chapter.id}" not found in questions/${chapter.id}.json`,
        )
      }
    }

    for (const lessonId of chapter.lessonIds) {
      lessonCount++
      let enStepSignature: string | null = null

      for (const lang of LANGS) {
        const lesson = readJson(
          join(contentDir, 'learn', lang, 'lessons', `${lessonId}.json`),
          LessonFileSchema,
        )
        lessonTitlesByLang[lang]![lessonId] = lesson.title
        if (lesson.id !== lessonId || lesson.chapter !== chapter.id) {
          throw new Error(`Lesson metadata mismatch in ${lang}/lessons/${lessonId}.json`)
        }

        const qSteps: string[] = []
        const sigParts: string[] = []
        for (const step of lesson.steps) {
          if (step.type === 'read') {
            sigParts.push('read')
          } else {
            const qInfo = chapterQuestionsByLang.get(lang)!.get(step.questionId)
            if (!qInfo) {
              throw new Error(
                `Lesson "${lessonId}" (${lang}) references missing question "${step.questionId}"`,
              )
            }
            if (qInfo.type !== step.type) {
              throw new Error(
                `Lesson "${lessonId}" (${lang}) step type "${step.type}" mismatches question "${step.questionId}" type "${qInfo.type}"`,
              )
            }
            qSteps.push(step.questionId)
            sigParts.push(`${step.type}:${step.questionId}`)
          }
        }

        const sig = sigParts.join('|')
        if (enStepSignature === null) {
          enStepSignature = sig
          lessonQuestions[lessonId] = qSteps
        } else if (sig !== enStepSignature) {
          throw new Error(`Step structure mismatch in ${lang}/lessons/${lessonId}.json`)
        }
      }
    }
  }

  for (const keyQId of Object.keys(answers)) {
    if (!allQuestionIds.has(keyQId)) {
      throw new Error(`Orphan answer key "${keyQId}" in answers.json`)
    }
  }

  if (options.validateQuran !== false) {
    const quranIndex = readJson(join(contentDir, 'quran', 'index.json'), QuranIndexSchema)
    const reciters = readJson(join(contentDir, 'quran', 'reciters.json'), QuranRecitersSchema)

    for (const surahMeta of quranIndex.surahs) {
      const surah = readJson(
        join(contentDir, 'quran', 'surahs', `${surahMeta.n}.json`),
        QuranSurahFileSchema,
      )
      if (surah.n !== surahMeta.n || surah.ayahs.length !== surahMeta.ayahs) {
        throw new Error(`Surah ${surahMeta.n} ayah count mismatch`)
      }
      const words = readJson(
        join(contentDir, 'quran', 'words', `${surahMeta.n}.json`),
        QuranWordsFileSchema,
      )
      if (words.n !== surahMeta.n || words.ayahs.length !== surahMeta.ayahs) {
        throw new Error(`Words ${surahMeta.n} ayah count mismatch`)
      }
    }

    const recitationsPath = join(contentDir, 'quran', 'recitations.json')
    if (existsSync(recitationsPath)) {
      const recitations = readJson(recitationsPath, RecitationsFileSchema)
      const ayahCounts = new Map(quranIndex.surahs.map((s) => [s.n, s.ayahs]))
      for (const occasion of recitations.occasions) {
        for (const item of occasion.items) {
          for (const passage of item.passages) {
            if (!isValidPassage(passage, (n) => ayahCounts.get(n))) {
              throw new Error(`Invalid recitation passage ${JSON.stringify(passage)}`)
            }
          }
        }
      }
    }

    for (const reciter of reciters.listen) {
      readJson(
        join(contentDir, 'quran', 'listen-timings', `${reciter.id}.json`),
        QuranListenTimingsSchema,
      )
    }
  }

  const journeysDir = join(contentDir, 'journeys')
  const hasJourneys = existsSync(journeysDir)
  if (hasJourneys) {
    for (const lang of LANGS) {
      const file = readJson(join(journeysDir, `${lang}.json`), JourneysFileSchema)
      for (const def of JOURNEYS) {
        if (file.journeys[def.id].days.length !== def.days) {
          throw new Error(`Journey ${def.id} in ${lang} must have ${def.days} days`)
        }
      }
    }
  }

  if (!options.checkOnly) {
    if (options.publicOutDir) {
      rmSync(options.publicOutDir, { recursive: true, force: true })
      mkdirSync(options.publicOutDir, { recursive: true })
      cpSync(join(contentDir, 'version.json'), join(options.publicOutDir, 'version.json'))
      for (const lang of LANGS) {
        cpSync(join(contentDir, 'learn', lang), join(options.publicOutDir, 'learn', lang), {
          recursive: true,
        })
        writeFileSync(
          join(options.publicOutDir, 'learn', lang, 'lesson-titles.json'),
          JSON.stringify(lessonTitlesByLang[lang] ?? {}),
          'utf8',
        )
      }
      if (hasJourneys) {
        cpSync(journeysDir, join(options.publicOutDir, 'journeys'), { recursive: true })
      }
      if (options.validateQuran !== false) {
        cpSync(join(contentDir, 'quran'), join(options.publicOutDir, 'quran'), {
          recursive: true,
        })
      }
    }

    if (options.workerGeneratedFile) {
      mkdirSync(dirname(options.workerGeneratedFile), { recursive: true })
      const chaptersMeta: Array<
        Pick<ChapterMeta, 'id' | 'month' | 'kind' | 'lessonIds' | 'days' | 'reviewQuestionIds'>
      > = enChapters.chapters.map((c) => ({
        id: c.id,
        month: c.month,
        ...(c.kind ? { kind: c.kind } : {}),
        lessonIds: c.lessonIds,
        ...(c.days ? { days: c.days } : {}),
        reviewQuestionIds: c.reviewQuestionIds,
      }))

      const generated = `// AUTO-GENERATED by scripts/build-content.ts. Do not edit by hand.
import type { ChapterScheduleMeta } from '@shared/contentSchema'

export const CONTENT_VERSION = ${JSON.stringify(versionObj.version)}
export const REVIEW_PASS_RATIO = ${JSON.stringify(enChapters.reviewPassRatio)}

export const CHAPTERS_META: readonly ChapterScheduleMeta[] = ${JSON.stringify(chaptersMeta)}

export const LESSON_QUESTIONS: Readonly<Record<string, readonly string[]>> = ${JSON.stringify(lessonQuestions)}

export const QUESTION_TO_CHAPTER: Readonly<Record<string, string>> = ${JSON.stringify(questionToChapter)}

export const ANSWERS_BY_QUESTION_ID: Readonly<Record<string, string>> = ${JSON.stringify(answers)}

export const LEARN_MORE_IDS: Readonly<Record<string, readonly string[]>> = ${JSON.stringify(learnMore)}
`
      writeFileSync(options.workerGeneratedFile, generated, 'utf8')
    }
  }

  return {
    version: versionObj.version,
    chapterCount: enChapters.chapters.length,
    lessonCount,
    questionCount: allQuestionIds.size,
  }
}

const isMain = process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]
if (isMain) {
  const checkOnly = process.argv.includes('--check')
  const root = process.cwd()
  const result = validateAndBuildContent({
    contentDir: join(root, 'content'),
    publicOutDir: join(root, 'public', 'content'),
    workerGeneratedFile: join(root, 'worker', 'generated', 'answers.ts'),
    checkOnly,
    validateQuran: true,
  })
  console.log(
    `content:${checkOnly ? 'check' : 'build'} passed (v${result.version}, ${result.chapterCount} chapters, ${result.lessonCount} lessons, ${result.questionCount} questions)`,
  )
}
