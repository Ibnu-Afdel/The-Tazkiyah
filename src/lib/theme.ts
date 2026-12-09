import type { Appearance } from '@shared/types'

let mediaQuery: MediaQueryList | null = null
let activeAppearance: Appearance = 'auto'

export function isDarkActive(appearance: Appearance): boolean {
  if (appearance === 'dark') return true
  if (appearance === 'light') return false
  return typeof window !== 'undefined' && window.matchMedia('(prefers-color-scheme: dark)').matches
}

export function applyTheme(appearance: Appearance): void {
  activeAppearance = appearance
  if (typeof document === 'undefined') return

  const dark = isDarkActive(appearance)
  document.documentElement.classList.toggle('dark', dark)

  const themeMeta = document.querySelector('meta[name="theme-color"]')
  if (themeMeta) {
    themeMeta.setAttribute('content', dark ? '#000000' : '#F6F8F7')
  }

  if (typeof window !== 'undefined' && !mediaQuery) {
    mediaQuery = window.matchMedia('(prefers-color-scheme: dark)')
    mediaQuery.addEventListener('change', () => {
      if (activeAppearance === 'auto') {
        applyTheme('auto')
      }
    })
  }
}
