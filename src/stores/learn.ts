import { computed, ref } from 'vue'
import { defineStore } from 'pinia'
import type { ChaptersFile } from '@shared/contentSchema'
import { buildLearnSchedule } from '@shared/learnSchedule'
import type { LearnProgressResponse } from '@shared/types'
import { apiRequest } from '@/lib/api'
import { loadChapters, loadLessonTitles } from '@/lib/learnContent'
import { useSessionStore } from '@/stores/session'

export const useLearnStore = defineStore('learn', () => {
  const session = useSessionStore()

  const chaptersFile = ref<ChaptersFile | null>(null)
  const lessonTitles = ref<Record<string, string>>({})
  const progress = ref<LearnProgressResponse | null>(null)
  const loading = ref(false)
  const error = ref<string | null>(null)

  const schedule = computed(() => {
    if (!chaptersFile.value || !session.user || !session.dates) return null
    return buildLearnSchedule({
      chapters: chaptersFile.value.chapters,
      userId: session.user.id,
      hijriYear: session.dates.hijri.year,
      hijriMonth: session.dates.hijri.month,
      hijriDay: session.dates.hijri.day,
      doneLessons: progress.value?.doneLessons ?? [],
      passedChapters: progress.value?.passedChapters.map((c) => c.chapterId) ?? [],
      quickReviewDoneToday: progress.value?.quickReviewDoneToday ?? false,
    })
  })

  async function loadLearnData(force = false): Promise<void> {
    if (!session.user) return
    if (loading.value && !force) return

    loading.value = true
    error.value = null
    try {
      const lang = session.user.lang
      const version = session.contentVersion
      const [chaptersData, titlesData, progressData] = await Promise.all([
        loadChapters(lang, version),
        loadLessonTitles(lang, version),
        apiRequest<LearnProgressResponse>('/learn/progress'),
      ])
      chaptersFile.value = chaptersData
      lessonTitles.value = titlesData
      progress.value = progressData
    } catch (err) {
      error.value = err instanceof Error ? err.message : 'Failed to load'
    } finally {
      loading.value = false
    }
  }

  function clearLearn(): void {
    chaptersFile.value = null
    lessonTitles.value = {}
    progress.value = null
    error.value = null
  }

  return {
    chaptersFile,
    lessonTitles,
    progress,
    loading,
    error,
    schedule,
    loadLearnData,
    clearLearn,
  }
})
