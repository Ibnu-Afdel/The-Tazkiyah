<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute, useRouter } from 'vue-router'
import IconArrowLeft from '~icons/ph/arrow-left'
import IconWifiSlash from '~icons/ph/wifi-slash'
import { useSessionStore } from '@/stores/session'
import TabBar from './TabBar.vue'

const { t } = useI18n()
const route = useRoute()
const router = useRouter()
const session = useSessionStore()

const showTabs = computed(() => route.meta.hideTabs !== true)
const showBack = computed(() => route.meta.subScreen === true)
const pageTitle = computed(() => {
  const titleKey = route.meta.titleKey as string | undefined
  return titleKey ? t(titleKey) : ''
})

const previewDay = computed(() => {
  if (!session.flags.demo) return null
  return session.settings?.ramadanPreviewDay ?? null
})

function goBack(): void {
  if (window.history.length > 1) {
    router.back()
  } else {
    void router.push('/')
  }
}

async function turnOffPreview(): Promise<void> {
  await session.updateSettings({ ramadan_preview_day: null })
}
</script>

<template>
  <div
    class="min-h-dvh bg-[var(--bg)] pt-[env(safe-area-inset-top)] pr-[env(safe-area-inset-right)] pl-[env(safe-area-inset-left)] text-[var(--text)]"
    :class="
      showTabs ? 'pb-[calc(72px+env(safe-area-inset-bottom))]' : 'pb-[env(safe-area-inset-bottom)]'
    "
  >
    <div
      v-if="!session.online"
      class="border-b border-[var(--hairline)] bg-[var(--sand)] px-4 py-2"
    >
      <div
        class="mx-auto flex max-w-[560px] items-center gap-2 text-xs font-medium text-[var(--text)]"
      >
        <IconWifiSlash class="h-4 w-4 shrink-0 text-[var(--danger)]" />
        <span>{{ t('app.offline') }}</span>
      </div>
    </div>

    <div
      v-if="previewDay && session.isAuthenticated"
      class="bg-[var(--night)] px-4 py-1 text-white"
    >
      <div
        class="mx-auto flex max-w-[560px] items-center justify-between gap-2 text-xs font-medium"
      >
        <span>{{ t('ramadan.previewBanner', { day: previewDay }) }}</span>
        <button
          type="button"
          class="inline-flex min-h-[44px] shrink-0 items-center px-1 text-xs font-semibold text-white"
          @click="turnOffPreview"
        >
          <span class="rounded-full bg-white/15 px-3 py-1 hover:bg-white/25">
            {{ t('ramadan.turnOffPreview') }}
          </span>
        </button>
      </div>
    </div>

    <header v-if="showBack" class="mx-auto flex max-w-[560px] items-center gap-2 px-4 pt-3 pb-1">
      <button
        type="button"
        :aria-label="t('app.back')"
        class="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-[var(--text)] hover:bg-[var(--hairline)]/60"
        @click="goBack"
      >
        <IconArrowLeft class="h-5 w-5 rtl:rotate-180" />
      </button>
      <h1 class="truncate text-lg font-bold">{{ pageTitle }}</h1>
    </header>

    <main class="mx-auto w-full max-w-[560px] px-4 py-4">
      <slot />
    </main>

    <TabBar v-if="showTabs" />
  </div>
</template>
