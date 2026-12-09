<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import Button from '@/components/ui/Button.vue'
import Card from '@/components/ui/Card.vue'
import { usePwaInstall } from '@/lib/pwa'
import { useSessionStore } from '@/stores/session'

const { t } = useI18n()
const session = useSessionStore()
const { standalone, canPromptNative, showIosGuide, isDismissed, triggerInstall, dismissInstall } =
  usePwaInstall()

const visible = computed(() => {
  if (standalone.value || isDismissed.value) return false
  if (session.visitCount < 2) return false
  return canPromptNative.value || showIosGuide.value
})
</script>

<template>
  <Card v-if="visible" class="space-y-3">
    <div class="flex items-start justify-between gap-3">
      <div class="space-y-1">
        <h2 class="text-base font-bold">{{ t('pwa.installTitle') }}</h2>
        <p class="text-sm text-[var(--muted)]">
          {{ showIosGuide && !canPromptNative ? t('pwa.iosInstallBody') : t('pwa.installBody') }}
        </p>
      </div>
      <svg
        v-if="showIosGuide && !canPromptNative"
        aria-hidden="true"
        viewBox="0 0 32 32"
        class="h-8 w-8 shrink-0 text-[var(--accent)]"
        fill="none"
      >
        <rect x="6" y="12" width="20" height="16" rx="4" stroke="currentColor" stroke-width="2" />
        <path
          d="M16 4v14M11 9l5-5 5 5"
          stroke="currentColor"
          stroke-width="2"
          stroke-linecap="round"
          stroke-linejoin="round"
        />
      </svg>
    </div>

    <div class="flex flex-wrap items-center gap-2">
      <Button v-if="canPromptNative" size="sm" @click="triggerInstall">
        {{ t('pwa.installAction') }}
      </Button>
      <Button variant="ghost" size="sm" @click="dismissInstall">
        {{ t('pwa.dismiss') }}
      </Button>
    </div>
  </Card>
</template>
