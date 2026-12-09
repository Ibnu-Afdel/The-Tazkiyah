import { ALIAS_WORDS, NICKNAME_BLOCKLIST } from './aliasWords'
import type { Lang } from './types'

export function generateAlias(userId: number, lang: Lang = 'en'): string {
  const words = ALIAS_WORDS[lang] ?? ALIAS_WORDS.en
  const seed = Math.abs(Math.trunc(userId))
  // Mix bits with prime multipliers so consecutive user IDs spread across words and numbers
  const adjIdx = (seed * 7 + 3) % words.adjectives.length
  const plantIdx = (seed * 13 + 5) % words.plants.length
  const num = 10 + ((seed * 29 + 17) % 90)
  const adj = words.adjectives[adjIdx] ?? 'Quiet'
  const plant = words.plants[plantIdx] ?? 'Olive'
  return `${adj} ${plant} ${num}`
}

export function normalizeNickname(raw: string): string {
  return raw.trim().replace(/\s+/g, ' ')
}

export function isValidNickname(raw: string): boolean {
  const cleaned = normalizeNickname(raw)
  if (cleaned.length < 3 || cleaned.length > 20) {
    return false
  }
  if (/[\r\n\t<>@]/.test(cleaned)) {
    return false
  }
  if (/\d{4,}/.test(cleaned)) {
    // Prevent phone numbers or long numeric IDs in nicknames
    return false
  }
  const lower = cleaned.toLowerCase()
  for (const blocked of NICKNAME_BLOCKLIST) {
    if (lower.includes(blocked)) {
      return false
    }
  }
  return true
}
