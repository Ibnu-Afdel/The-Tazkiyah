<script setup lang="ts">
import { computed, onMounted, onUnmounted } from 'vue'
import { RouterView } from 'vue-router'
import { Toaster } from 'vue-sonner'
import 'vue-sonner/style.css'
import AppShell from '@/components/AppShell.vue'
import { isDarkActive } from '@/lib/theme'
import { useSessionStore } from '@/stores/session'

const session = useSessionStore()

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
  <Toaster :theme="toasterTheme" :dir="toasterDir" position="top-center" />
</template>
