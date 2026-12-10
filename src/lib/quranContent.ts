export interface QuranSurahMeta {
  n: number
  nameAr: string
  name: string
  meaning: string
  ayahs: number
  basmala: boolean
}

export interface QuranIndexFile {
  basmala: string
  surahs: QuranSurahMeta[]
}

export interface QuranAyahItem {
  n: number
  g: number
  ar: string
  en: string
  am: string
}

export interface QuranSurahFile {
  n: number
  ayahs: QuranAyahItem[]
}

export interface QuranWordsFile {
  n: number
  lang: string
  ayahs: Array<Array<[string, string]>>
}

export interface ListenReciterItem {
  id: string
  name: string
  nameAr: string
  popular: boolean
  mp3quranRead: number
  missingSurahs: number[]
}

export interface MemorizeReciterItem {
  id: string
  bitrate: number
  name: string
  nameAr: string
  popular: boolean
}

export interface QuranRecitersFile {
  listen: ListenReciterItem[]
  memorize: {
    urlPattern: string
    reciters: MemorizeReciterItem[]
  }
}

export interface ListenTimingsFile {
  surahs: Record<
    string,
    {
      url: string
      times: Array<[number, number]>
    }
  >
}

export interface LastReadPosition {
  surah: number
  ayah: number
  name: string
  nameAr: string
  updatedAt: string
}

const LAST_READ_KEY = 'tazkiyah_quran_last_read_v1'
let cachedIndex: QuranIndexFile | null = null
let cachedReciters: QuranRecitersFile | null = null
const cachedTimings = new Map<string, ListenTimingsFile>()

async function fetchJson<T>(path: string, version: string): Promise<T> {
  const sep = path.includes('?') ? '&' : '?'
  const res = await fetch(`${path}${sep}v=${encodeURIComponent(version)}`)
  if (!res.ok) {
    throw new Error(`Failed to fetch ${path}: ${res.status}`)
  }
  return (await res.json()) as T
}

export async function loadQuranIndex(version: string): Promise<QuranIndexFile> {
  if (cachedIndex) return cachedIndex
  cachedIndex = await fetchJson<QuranIndexFile>('/content/quran/index.json', version)
  return cachedIndex
}

export async function loadSurahText(surah: number, version: string): Promise<QuranSurahFile> {
  return fetchJson<QuranSurahFile>(`/content/quran/surahs/${surah}.json`, version)
}

export async function loadSurahWords(surah: number, version: string): Promise<QuranWordsFile> {
  return fetchJson<QuranWordsFile>(`/content/quran/words/${surah}.json`, version)
}

export async function loadQuranReciters(version: string): Promise<QuranRecitersFile> {
  if (cachedReciters) return cachedReciters
  cachedReciters = await fetchJson<QuranRecitersFile>('/content/quran/reciters.json', version)
  return cachedReciters
}

export async function loadListenTimings(
  reciterId: string,
  version: string,
): Promise<ListenTimingsFile> {
  const existing = cachedTimings.get(reciterId)
  if (existing) return existing
  const loaded = await fetchJson<ListenTimingsFile>(
    `/content/quran/listen-timings/${encodeURIComponent(reciterId)}.json`,
    version,
  )
  cachedTimings.set(reciterId, loaded)
  return loaded
}

export function buildMemorizeAudioUrl(
  urlPattern: string,
  reciter: MemorizeReciterItem,
  globalAyah: number,
): string {
  return urlPattern
    .replace('{bitrate}', String(reciter.bitrate))
    .replace('{id}', reciter.id)
    .replace('{globalAyah}', String(globalAyah))
}

export function getLastReadPosition(): LastReadPosition | null {
  if (typeof localStorage === 'undefined') return null
  const raw = localStorage.getItem(LAST_READ_KEY)
  if (!raw) return null
  try {
    const parsed = JSON.parse(raw) as LastReadPosition
    if (typeof parsed.surah === 'number' && typeof parsed.ayah === 'number') {
      return parsed
    }
    return null
  } catch {
    return null
  }
}

export function setLastReadPosition(pos: Omit<LastReadPosition, 'updatedAt'>): void {
  if (typeof localStorage === 'undefined') return
  const payload: LastReadPosition = {
    ...pos,
    updatedAt: new Date().toISOString(),
  }
  localStorage.setItem(LAST_READ_KEY, JSON.stringify(payload))
}

export function clearLastReadPosition(): void {
  if (typeof localStorage === 'undefined') return
  localStorage.removeItem(LAST_READ_KEY)
}
