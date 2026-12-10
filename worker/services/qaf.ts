import type { Lang, LearnMorePassage } from '@shared/types'
import trustedAuthorsJson from '../../content/learn/sources/trusted_authors.json'

const QAF_BASE = 'https://api.qaf.ai/v1'
const TRUSTED_AUTHOR_IDS: readonly number[] = trustedAuthorsJson.authors.map((a) => a.id)
const TRUSTED_AUTHOR_SET = new Set<number>(TRUSTED_AUTHOR_IDS)

interface QafAuthorObj {
  id?: number
  name?: string
  nameArabic?: string
}

interface QafBookObj {
  id?: number
  title?: string
  titleArabic?: string
}

interface QafPassageRaw {
  id?: string
  text?: string
  url?: string
  turathUrl?: string
  pages?: string | number | null
  volume?: string | number | null
  book?: QafBookObj | string
  author?: QafAuthorObj | string
}

interface QafSearchResponse {
  results?: QafPassageRaw[]
}

function qafLocaleForLang(lang: Lang): 'ar' | 'en' {
  return lang === 'ar' ? 'ar' : 'en'
}

function formatPassageText(raw: string): string {
  const clean = raw.trim()
  if (clean.length <= 900) return clean
  return `${clean.slice(0, 897).trimEnd()}…`
}

function mapRawPassage(raw: QafPassageRaw, locale: 'ar' | 'en'): LearnMorePassage | null {
  if (!raw.id || !raw.text || typeof raw.text !== 'string') return null

  const bookName =
    typeof raw.book === 'string'
      ? raw.book
      : locale === 'ar'
        ? (raw.book?.titleArabic ?? raw.book?.title ?? '')
        : (raw.book?.title ?? raw.book?.titleArabic ?? '')

  const authorName =
    typeof raw.author === 'string'
      ? raw.author
      : locale === 'ar'
        ? (raw.author?.nameArabic ?? raw.author?.name ?? '')
        : (raw.author?.name ?? raw.author?.nameArabic ?? '')

  const url = raw.url ?? raw.turathUrl ?? 'https://qaf.ai'
  const volume =
    raw.volume !== undefined && raw.volume !== null && String(raw.volume).length > 0
      ? String(raw.volume)
      : null
  const page =
    raw.pages !== undefined && raw.pages !== null && String(raw.pages).length > 0
      ? String(raw.pages)
      : null

  return {
    id: raw.id,
    text: formatPassageText(raw.text),
    book: bookName || 'Classical source',
    author: authorName || 'Scholar',
    volume,
    page,
    url,
  }
}

async function fetchQafPassage(
  apiKey: string,
  passageId: string,
  locale: 'ar' | 'en',
): Promise<LearnMorePassage | null> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 6000)
  try {
    const res = await fetch(
      `${QAF_BASE}/passages/${encodeURIComponent(passageId)}?locale=${locale}`,
      {
        headers: {
          Authorization: `Bearer ${apiKey}`,
          Accept: 'application/json',
        },
        signal: controller.signal,
      },
    )
    if (!res.ok) return null
    const raw = (await res.json()) as QafPassageRaw
    return mapRawPassage({ ...raw, id: raw.id ?? passageId }, locale)
  } catch {
    return null
  } finally {
    clearTimeout(timer)
  }
}

async function searchQafFallback(
  apiKey: string,
  query: string,
  locale: 'ar' | 'en',
): Promise<LearnMorePassage[]> {
  const trimmed = query.trim().slice(0, 500)
  if (!trimmed) return []

  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 6000)
  try {
    const res = await fetch(`${QAF_BASE}/search`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({
        query: trimmed,
        filters: { authorIds: TRUSTED_AUTHOR_IDS },
        limit: 3,
        locale,
      }),
      signal: controller.signal,
    })
    if (!res.ok) return []
    const body = (await res.json()) as QafSearchResponse
    const out: LearnMorePassage[] = []
    for (const item of body.results ?? []) {
      const authorId = typeof item.author === 'object' ? item.author?.id : undefined
      if (authorId !== undefined && !TRUSTED_AUTHOR_SET.has(authorId)) continue
      const mapped = mapRawPassage(item, locale)
      if (mapped) out.push(mapped)
      if (out.length >= 3) break
    }
    return out
  } catch {
    return []
  } finally {
    clearTimeout(timer)
  }
}

export async function fetchLearnMorePassages(
  apiKey: string,
  passageIds: readonly string[],
  lang: Lang,
  fallbackQuery?: string,
): Promise<LearnMorePassage[]> {
  const locale = qafLocaleForLang(lang)
  const targetIds = passageIds.slice(0, 3)

  const reads = await Promise.all(targetIds.map((id) => fetchQafPassage(apiKey, id, locale)))
  const passages = reads.filter((p): p is LearnMorePassage => p !== null)

  if (passages.length > 0) {
    return passages
  }

  if (fallbackQuery) {
    return searchQafFallback(apiKey, fallbackQuery, locale)
  }
  return []
}
