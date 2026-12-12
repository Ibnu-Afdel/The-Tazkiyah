import { computed, ref } from 'vue'
import { useRegisterSW } from 'virtual:pwa-register/vue'

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>
}

const deferredPrompt = ref<BeforeInstallPromptEvent | null>(null)

let listenersBound = false

export function isStandaloneMode(): boolean {
  if (typeof window === 'undefined') return false
  const nav = window.navigator as Navigator & { standalone?: boolean }
  return window.matchMedia('(display-mode: standalone)').matches || nav.standalone === true
}

export function isIosSafari(): boolean {
  if (typeof navigator === 'undefined') return false
  const ua = navigator.userAgent
  const isIos = /iP(hone|ad|od)/.test(ua)
  const isSafari = /Safari/.test(ua) && !/CriOS|FxiOS|EdgiOS/.test(ua)
  return isIos && isSafari
}

export function bindInstallListeners(): void {
  if (typeof window === 'undefined' || listenersBound) return
  listenersBound = true

  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault()
    deferredPrompt.value = event as BeforeInstallPromptEvent
  })

  window.addEventListener('appinstalled', () => {
    deferredPrompt.value = null
  })
}

export function usePwaInstall() {
  bindInstallListeners()

  const standalone = computed(() => isStandaloneMode())
  const canPromptNative = computed(() => !standalone.value && Boolean(deferredPrompt.value))
  const showIosGuide = computed(() => !standalone.value && isIosSafari())

  async function triggerInstall(): Promise<boolean> {
    const evt = deferredPrompt.value
    if (!evt) return false
    await evt.prompt()
    const choice = await evt.userChoice
    if (choice.outcome === 'accepted') {
      deferredPrompt.value = null
      return true
    }
    return false
  }

  return {
    standalone,
    canPromptNative,
    showIosGuide,
    triggerInstall,
  }
}

export function usePwaUpdate() {
  const { needRefresh, updateServiceWorker } = useRegisterSW({
    immediate: true,
  })
  return {
    needRefresh,
    updateServiceWorker,
  }
}
