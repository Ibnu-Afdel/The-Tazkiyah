import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

const ROOT = process.cwd()

function collectLeafKeys(obj: unknown, prefix = ''): string[] {
  if (typeof obj !== 'object' || obj === null || Array.isArray(obj)) {
    return prefix ? [prefix] : []
  }
  const keys: string[] = []
  for (const [k, v] of Object.entries(obj)) {
    const next = prefix ? `${prefix}.${k}` : k
    if (typeof v === 'object' && v !== null && !Array.isArray(v)) {
      keys.push(...collectLeafKeys(v, next))
    } else {
      keys.push(next)
    }
  }
  return keys
}

function checkVersionJson(): void {
  const versionPath = join(ROOT, 'content', 'version.json')
  if (!existsSync(versionPath)) {
    throw new Error('Missing content/version.json')
  }
  const raw = JSON.parse(readFileSync(versionPath, 'utf8')) as { version?: unknown }
  if (typeof raw.version !== 'string' || raw.version.length === 0) {
    throw new Error('content/version.json must have a non-empty string "version"')
  }
}

function checkI18nParity(): void {
  const i18nDir = join(ROOT, 'src', 'i18n')
  const locales = ['en', 'am', 'ar'] as const
  const files = locales.map((lang) => ({ lang, path: join(i18nDir, `${lang}.json`) }))
  const present = files.filter((f) => existsSync(f.path))
  if (present.length === 0) {
    return
  }
  if (present.length !== locales.length) {
    const missing = files.filter((f) => !existsSync(f.path)).map((f) => f.lang)
    throw new Error(`Missing i18n locale file(s): ${missing.join(', ')}`)
  }
  const keySets = new Map<string, Set<string>>()
  for (const { lang, path } of files) {
    const data = JSON.parse(readFileSync(path, 'utf8')) as unknown
    keySets.set(lang, new Set(collectLeafKeys(data)))
  }
  const enKeys = keySets.get('en')!
  for (const lang of ['am', 'ar'] as const) {
    const other = keySets.get(lang)!
    const missing = [...enKeys].filter((k) => !other.has(k))
    const extra = [...other].filter((k) => !enKeys.has(k))
    if (missing.length > 0) {
      throw new Error(`Locale "${lang}" is missing keys: ${missing.join(', ')}`)
    }
    if (extra.length > 0) {
      throw new Error(`Locale "${lang}" has extra keys not in en: ${extra.join(', ')}`)
    }
  }
}

checkVersionJson()
checkI18nParity()
console.log('content:check passed')
