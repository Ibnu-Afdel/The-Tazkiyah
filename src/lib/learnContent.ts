import type { ChaptersFile, LessonFile, QuestionItem } from '@shared/contentSchema'
import type { Lang } from '@shared/types'

const chaptersCache = new Map<string, ChaptersFile>()
const titlesCache = new Map<string, Record<string, string>>()
const lessonCache = new Map<string, LessonFile>()
const questionsCache = new Map<string, Map<string, QuestionItem>>()

async function fetchContentJson<T>(path: string, version: string): Promise<T> {
  const res = await fetch(`/content/${path}?v=${encodeURIComponent(version)}`)
  if (!res.ok) {
    throw new Error(`Failed to fetch content: ${path} (${res.status})`)
  }
  return (await res.json()) as T
}

export async function loadChapters(lang: Lang, version: string): Promise<ChaptersFile> {
  const key = `${lang}:${version}`
  const hit = chaptersCache.get(key)
  if (hit) return hit
  const data = await fetchContentJson<ChaptersFile>(`learn/${lang}/chapters.json`, version)
  chaptersCache.set(key, data)
  return data
}

export async function loadLessonTitles(
  lang: Lang,
  version: string,
): Promise<Record<string, string>> {
  const key = `${lang}:${version}`
  const hit = titlesCache.get(key)
  if (hit) return hit
  const data = await fetchContentJson<Record<string, string>>(
    `learn/${lang}/lesson-titles.json`,
    version,
  )
  titlesCache.set(key, data)
  return data
}

export async function loadLesson(
  lang: Lang,
  lessonId: string,
  version: string,
): Promise<LessonFile> {
  const key = `${lang}:${version}:${lessonId}`
  const hit = lessonCache.get(key)
  if (hit) return hit
  const data = await fetchContentJson<LessonFile>(`learn/${lang}/lessons/${lessonId}.json`, version)
  lessonCache.set(key, data)
  return data
}

export async function loadChapterQuestions(
  lang: Lang,
  chapterId: string,
  version: string,
): Promise<Map<string, QuestionItem>> {
  const key = `${lang}:${version}:${chapterId}`
  const hit = questionsCache.get(key)
  if (hit) return hit
  const list = await fetchContentJson<QuestionItem[]>(
    `learn/${lang}/questions/${chapterId}.json`,
    version,
  )
  const map = new Map(list.map((q) => [q.id, q]))
  questionsCache.set(key, map)
  return map
}
