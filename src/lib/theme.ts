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

  const themeMetas = document.querySelectorAll('meta[name="theme-color"]')
  const barColor = dark ? '#000000' : '#f8faf9'
  themeMetas.forEach((meta) => {
    meta.setAttribute('content', barColor)
  })

  const appleBarMeta = document.querySelector('meta[name="apple-mobile-web-app-status-bar-style"]')
  if (appleBarMeta) {
    appleBarMeta.setAttribute('content', dark ? 'black' : 'default')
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
