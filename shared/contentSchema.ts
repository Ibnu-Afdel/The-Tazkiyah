import * as v from 'valibot'
import { JOURNEY_IDS, type JourneyId } from './journeys.ts'
import { RECITATION_OCCASIONS } from './recitations.ts'

export const VersionSchema = v.object({
  version: v.pipe(v.string(), v.minLength(1)),
})

export const ChapterSchema = v.object({
  id: v.pipe(v.string(), v.minLength(1)),
  month: v.nullable(v.pipe(v.number(), v.integer(), v.minValue(1), v.maxValue(12))),
  kind: v.optional(v.literal('event')),
  title: v.pipe(v.string(), v.minLength(1)),
  theme: v.pipe(v.string(), v.minLength(1)),
  lessonIds: v.pipe(v.array(v.pipe(v.string(), v.minLength(1))), v.minLength(1)),
  days: v.optional(v.array(v.pipe(v.number(), v.integer(), v.minValue(1), v.maxValue(30)))),
  reviewQuestionIds: v.array(v.pipe(v.string(), v.minLength(1))),
  status: v.optional(v.string()),
})

export const ChaptersFileSchema = v.object({
  reviewPassRatio: v.pipe(v.number(), v.minValue(0.1), v.maxValue(1)),
  chapters: v.pipe(v.array(ChapterSchema), v.minLength(1)),
})

export const ReadStepSchema = v.object({
  type: v.literal('read'),
  title: v.pipe(v.string(), v.minLength(1)),
  body: v.pipe(v.string(), v.minLength(1)),
  arabic: v.nullable(v.string()),
})

export const QuestionStepSchema = v.object({
  type: v.picklist(['choose', 'truefalse']),
  questionId: v.pipe(v.string(), v.minLength(1)),
})

export const LessonStepSchema = v.variant('type', [ReadStepSchema, QuestionStepSchema])

export const LessonFileSchema = v.object({
  id: v.pipe(v.string(), v.minLength(1)),
  chapter: v.pipe(v.string(), v.minLength(1)),
  title: v.pipe(v.string(), v.minLength(1)),
  needs_review: v.optional(v.boolean()),
  steps: v.pipe(v.array(LessonStepSchema), v.minLength(1)),
})

export const QuestionOptionSchema = v.object({
  id: v.pipe(v.string(), v.minLength(1)),
  text: v.pipe(v.string(), v.minLength(1)),
})

export const QuestionItemSchema = v.object({
  id: v.pipe(v.string(), v.minLength(1)),
  type: v.picklist(['choose', 'truefalse']),
  prompt: v.pipe(v.string(), v.minLength(1)),
  options: v.pipe(v.array(QuestionOptionSchema), v.minLength(2)),
  explanation: v.pipe(v.string(), v.minLength(1)),
  source: v.pipe(v.string(), v.minLength(1)),
  needs_review: v.optional(v.boolean()),
})

export const QuestionsFileSchema = v.array(QuestionItemSchema)
export const AnswersFileSchema = v.record(v.string(), v.pipe(v.string(), v.minLength(1)))
export const LearnMoreFileSchema = v.record(
  v.string(),
  v.pipe(v.array(v.pipe(v.string(), v.minLength(1))), v.minLength(1)),
)

export const QuranSurahMetaSchema = v.object({
  n: v.pipe(v.number(), v.integer(), v.minValue(1), v.maxValue(114)),
  nameAr: v.pipe(v.string(), v.minLength(1)),
  name: v.pipe(v.string(), v.minLength(1)),
  meaning: v.pipe(v.string(), v.minLength(1)),
  ayahs: v.pipe(v.number(), v.integer(), v.minValue(1)),
  basmala: v.boolean(),
})

export const QuranIndexSchema = v.object({
  _source: v.optional(v.record(v.string(), v.unknown())),
  basmala: v.pipe(v.string(), v.minLength(1)),
  surahs: v.pipe(v.array(QuranSurahMetaSchema), v.length(114)),
})

export const QuranAyahSchema = v.object({
  n: v.pipe(v.number(), v.integer(), v.minValue(1)),
  g: v.pipe(v.number(), v.integer(), v.minValue(1), v.maxValue(6236)),
  ar: v.pipe(v.string(), v.minLength(1)),
  en: v.pipe(v.string(), v.minLength(1)),
  am: v.pipe(v.string(), v.minLength(1)),
})

export const QuranSurahFileSchema = v.object({
  n: v.pipe(v.number(), v.integer(), v.minValue(1), v.maxValue(114)),
  ayahs: v.pipe(v.array(QuranAyahSchema), v.minLength(1)),
})

export const QuranWordsFileSchema = v.object({
  n: v.pipe(v.number(), v.integer(), v.minValue(1), v.maxValue(114)),
  lang: v.literal('en'),
  ayahs: v.array(v.array(v.tuple([v.string(), v.string()]))),
})

export const QuranRecitersSchema = v.object({
  _source: v.optional(v.string()),
  listen: v.pipe(
    v.array(
      v.object({
        id: v.pipe(v.string(), v.minLength(1)),
        name: v.pipe(v.string(), v.minLength(1)),
        nameAr: v.pipe(v.string(), v.minLength(1)),
        popular: v.boolean(),
        mp3quranRead: v.number(),
        missingSurahs: v.array(v.number()),
      }),
    ),
    v.minLength(1),
  ),
  memorize: v.object({
    urlPattern: v.pipe(v.string(), v.minLength(1)),
    reciters: v.pipe(
      v.array(
        v.object({
          id: v.pipe(v.string(), v.minLength(1)),
          bitrate: v.number(),
          name: v.pipe(v.string(), v.minLength(1)),
          nameAr: v.pipe(v.string(), v.minLength(1)),
          popular: v.boolean(),
        }),
      ),
      v.minLength(1),
    ),
  }),
})

export const QuranListenTimingsSchema = v.object({
  _source: v.optional(v.string()),
  surahs: v.record(
    v.string(),
    v.object({
      url: v.pipe(v.string(), v.minLength(1)),
      times: v.array(v.tuple([v.number(), v.number()])),
    }),
  ),
})

export const RecitationsFileSchema = v.object({
  _status: v.string(),
  _note: v.string(),
  occasions: v.array(
    v.object({
      id: v.picklist(RECITATION_OCCASIONS),
      items: v.array(
        v.object({
          passages: v.pipe(
            v.array(
              v.object({
                surah: v.number(),
                from: v.optional(v.number()),
                to: v.optional(v.number()),
              }),
            ),
            v.minLength(1),
          ),
          repeat: v.optional(v.number()),
          virtue: v.object({
            en: v.pipe(v.string(), v.minLength(1)),
            am: v.nullable(v.string()),
            ar: v.nullable(v.string()),
          }),
          source: v.pipe(v.string(), v.minLength(1)),
          sourceAr: v.string(),
          url: v.optional(v.string()),
        }),
      ),
    }),
  ),
})

const JourneyTextSchema = v.object({
  title: v.pipe(v.string(), v.minLength(1)),
  description: v.pipe(v.string(), v.minLength(1)),
  badge: v.pipe(v.string(), v.minLength(1)),
  days: v.array(v.pipe(v.string(), v.minLength(1))),
})

export const JourneysFileSchema = v.object({
  _status: v.string(),
  _note: v.string(),
  journeys: v.object(
    Object.fromEntries(JOURNEY_IDS.map((id) => [id, JourneyTextSchema])) as Record<
      JourneyId,
      typeof JourneyTextSchema
    >,
  ),
})

export type ChapterMeta = v.InferOutput<typeof ChapterSchema>
export type ChapterScheduleMeta = Pick<
  ChapterMeta,
  'id' | 'month' | 'kind' | 'lessonIds' | 'days' | 'reviewQuestionIds'
>
export type ChaptersFile = v.InferOutput<typeof ChaptersFileSchema>
export type LessonFile = v.InferOutput<typeof LessonFileSchema>
export type QuestionItem = v.InferOutput<typeof QuestionItemSchema>
