// Journeys on the client: the day texts (content/journeys/<lang>.json) and the
// user's journey state, shared by the Today card and the journey screen.
import { ref } from 'vue'
import type { JourneyId, JourneyText, JourneysFile } from '@shared/journeys'
import type { JourneyStateResponse, Lang } from '@shared/types'
import { apiRequest } from '@/lib/api'

const files = new Map<string, Promise<JourneysFile>>()

export function loadJourneyTexts(lang: Lang, version: string): Promise<JourneysFile> {
  const key = `${lang}:${version}`
  let file = files.get(key)
  if (!file) {
    file = fetch(`/content/journeys/${lang}.json?v=${encodeURIComponent(version)}`).then((res) => {
      if (!res.ok) throw new Error(`journeys ${res.status}`)
      return res.json() as Promise<JourneysFile>
    })
    file.catch(() => files.delete(key))
    files.set(key, file)
  }
  return file
}

export function journeyText(file: JourneysFile | null, id: JourneyId): JourneyText | null {
  return file?.journeys[id] ?? null
}

export const journeyState = ref<JourneyStateResponse | null>(null)

export async function loadJourneyState(): Promise<JourneyStateResponse> {
  const state = await apiRequest<JourneyStateResponse>('/journeys')
  journeyState.value = state
  return state
}

export async function setJourneyDay(id: JourneyId, day: number, done: boolean): Promise<void> {
  journeyState.value = await apiRequest<JourneyStateResponse>(`/journeys/${id}/days/${day}`, {
    method: 'PUT',
    body: { done },
  })
}
