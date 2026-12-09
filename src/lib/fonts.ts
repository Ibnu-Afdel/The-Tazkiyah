import type { Lang } from '@shared/types'

let amLoaded = false
let arLoaded = false

export async function ensureLanguageFont(lang: Lang): Promise<void> {
  if (lang === 'am' && !amLoaded) {
    amLoaded = true
    await Promise.all([
      import('@fontsource/noto-sans-ethiopic/ethiopic-400.css'),
      import('@fontsource/noto-sans-ethiopic/ethiopic-600.css'),
      import('@fontsource/noto-sans-ethiopic/ethiopic-700.css'),
    ])
  } else if (lang === 'ar' && !arLoaded) {
    arLoaded = true
    await Promise.all([
      import('@fontsource/noto-naskh-arabic/arabic-400.css'),
      import('@fontsource/noto-naskh-arabic/arabic-600.css'),
      import('@fontsource/noto-naskh-arabic/arabic-700.css'),
    ])
  }
}
