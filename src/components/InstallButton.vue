<script setup lang="ts">
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import IconDownload from '~icons/ph/download-simple-bold'
import Dialog from '@/components/ui/Dialog.vue'
import { usePwaInstall } from '@/lib/pwa'

const { t } = useI18n()
const { canPromptNative, showIosGuide, triggerInstall } = usePwaInstall()
const guideOpen = ref(false)

const visible = computed(() => canPromptNative.value || showIosGuide.value)

async function install(): Promise<void> {
  if (canPromptNative.value) {
    await triggerInstall()
    return
  }
  guideOpen.value = true
}
</script>

<template>
  <template v-if="visible">
    <button
      type="button"
      :aria-label="t('pwa.installTitle')"
      :title="t('pwa.installTitle')"
      class="press-row inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-[var(--accent)]/30 bg-[var(--accent-soft)] text-[var(--accent)] hover:border-[var(--accent)]/50"
      @click="install"
    >
      <IconDownload class="h-5 w-5" />
    </button>

    <Dialog v-model:open="guideOpen" :sheet="true" :title="t('pwa.installTitle')">
      <div class="space-y-4 pb-2">
        <p class="text-sm text-[var(--muted)]">{{ t('pwa.installBody') }}</p>
        <div
          class="flex items-center gap-3 rounded-[14px] border border-[var(--hairline)] bg-[var(--bg)] p-3"
        >
          <svg
            aria-hidden="true"
            viewBox="0 0 32 32"
            class="h-8 w-8 shrink-0 text-[var(--accent)]"
            fill="none"
          >
            <rect
              x="6"
              y="12"
              width="20"
              height="16"
              rx="4"
              stroke="currentColor"
              stroke-width="2"
            />
            <path
              d="M16 4v14M11 9l5-5 5 5"
              stroke="currentColor"
              stroke-width="2"
              stroke-linecap="round"
              stroke-linejoin="round"
            />
          </svg>
          <p class="text-sm font-medium text-[var(--text)]">{{ t('pwa.iosInstallBody') }}</p>
        </div>
      </div>
    </Dialog>
  </template>
</template>
