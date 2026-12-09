import { createI18n } from 'vue-i18n'
import type { Lang } from '@shared/types'
import { ensureLanguageFont } from '@/lib/fonts'
import am from './am.json'
import ar from './ar.json'
import en from './en.json'

const LANG_STORAGE_KEY = 'tazkiyah_lang'

export function detectInitialLang(): Lang {
  if (typeof localStorage !== 'undefined') {
    const saved = localStorage.getItem(LANG_STORAGE_KEY)
    if (saved === 'en' || saved === 'am' || saved === 'ar') {
      return saved
    }
  }
  if (typeof navigator !== 'undefined') {
    const nav = navigator.language.toLowerCase()
    if (nav.startsWith('ar')) return 'ar'
    if (nav.startsWith('am')) return 'am'
  }
  return 'en'
}

export const i18n = createI18n({
  legacy: false,
  locale: detectInitialLang(),
  fallbackLocale: 'en',
  messages: {
    en,
    am,
    ar,
  },
  pluralRules: {
    ar(choice: number): number {
      if (choice === 0) return 0
      if (choice === 1) return 1
      if (choice === 2) return 2
      const mod100 = choice % 100
      if (mod100 >= 3 && mod100 <= 10) return 3
      if (mod100 >= 11 && mod100 <= 99) return 4
      return 5
    },
  },
})

export async function applyLanguage(lang: Lang): Promise<void> {
  i18n.global.locale.value = lang
  if (typeof localStorage !== 'undefined') {
    localStorage.setItem(LANG_STORAGE_KEY, lang)
  }
  if (typeof document !== 'undefined') {
    document.documentElement.lang = lang
    document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr'
  }
  await ensureLanguageFont(lang)
}
