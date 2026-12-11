<script setup lang="ts">
import { computed, onMounted, onUnmounted, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { RouterView } from 'vue-router'
import { Toaster, toast } from 'vue-sonner'
import 'vue-sonner/style.css'
import AppShell from '@/components/AppShell.vue'
import { bindInstallListeners, usePwaUpdate } from '@/lib/pwa'
import { isDarkActive } from '@/lib/theme'
import { useSessionStore } from '@/stores/session'

const { t } = useI18n()
const session = useSessionStore()
const { needRefresh, updateServiceWorker } = usePwaUpdate()

watch(
  needRefresh,
  (ready) => {
    if (!ready) return
    toast(t('pwa.updateReady'), {
      duration: Number.POSITIVE_INFINITY,
      action: {
        label: t('pwa.refresh'),
        onClick: () => {
          void updateServiceWorker(true)
        },
      },
    })
  },
  { immediate: true },
)

const toasterTheme = computed(() => {
  const appearance = session.settings?.appearance ?? 'auto'
  return isDarkActive(appearance) ? 'dark' : 'light'
})

const toasterDir = computed(() => (session.user?.lang === 'ar' ? 'rtl' : 'ltr'))

function handleOnline(): void {
  session.setOnline(true)
}

function handleOffline(): void {
  session.setOnline(false)
}

onMounted(() => {
  bindInstallListeners()
  window.addEventListener('online', handleOnline)
  window.addEventListener('offline', handleOffline)
})

onUnmounted(() => {
  window.removeEventListener('online', handleOnline)
  window.removeEventListener('offline', handleOffline)
})
</script>

<template>
  <AppShell>
    <RouterView />
  </AppShell>
  <Toaster
    :theme="toasterTheme"
    :dir="toasterDir"
    position="bottom-center"
    :mobile-offset="{ bottom: 'calc(76px + env(safe-area-inset-bottom, 0px))' }"
    :offset="{ bottom: 'calc(76px + env(safe-area-inset-bottom, 0px))' }"
  />
</template>
