<script setup lang="ts">
import { onUnmounted, ref, watch, type CSSProperties } from 'vue'
import {
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogOverlay,
  DialogPortal,
  DialogRoot,
  DialogTitle,
} from 'reka-ui'
import { useI18n } from 'vue-i18n'
import IconX from '~icons/ph/x'

interface Props {
  open: boolean
  title: string
  description?: string
  sheet?: boolean
}

const props = withDefaults(defineProps<Props>(), {
  description: undefined,
  sheet: false,
})

const emit = defineEmits<{
  'update:open': [value: boolean]
}>()

const { t } = useI18n()

const sheetStyle = ref<CSSProperties>({})

function syncVisualViewport(): void {
  if (typeof window === 'undefined' || !window.visualViewport) {
    sheetStyle.value = {}
    return
  }
  const vv = window.visualViewport
  const keyboardInset = Math.max(0, Math.round(window.innerHeight - vv.height - vv.offsetTop))
  if (keyboardInset > 40) {
    sheetStyle.value = {
      bottom: `${keyboardInset}px`,
      maxHeight: `${Math.round(vv.height * 0.88)}px`,
      paddingBottom: '1.25rem',
    }
  } else {
    sheetStyle.value = {}
  }
}

function unbindVisualViewport(): void {
  if (typeof window === 'undefined' || !window.visualViewport) return
  window.visualViewport.removeEventListener('resize', syncVisualViewport)
  window.visualViewport.removeEventListener('scroll', syncVisualViewport)
  sheetStyle.value = {}
}

watch(
  () => [props.open, props.sheet] as const,
  ([isOpen, isSheet]) => {
    unbindVisualViewport()
    if (isOpen && isSheet && typeof window !== 'undefined' && window.visualViewport) {
      syncVisualViewport()
      window.visualViewport.addEventListener('resize', syncVisualViewport)
      window.visualViewport.addEventListener('scroll', syncVisualViewport)
    }
  },
  { immediate: true },
)

onUnmounted(() => {
  unbindVisualViewport()
})
</script>

<template>
  <DialogRoot :open="props.open" @update:open="emit('update:open', $event)">
    <DialogPortal>
      <DialogOverlay class="taz-overlay fixed inset-0 z-50 bg-black/50 backdrop-blur-[2px]" />
      <DialogContent
        :style="props.sheet ? sheetStyle : undefined"
        :class="
          props.sheet
            ? 'taz-sheet sheet-bottom fixed inset-x-0 bottom-0 z-50 mx-auto max-h-[88dvh] w-full max-w-[560px] overflow-y-auto overscroll-contain rounded-t-[28px] border-t border-[var(--hairline)] bg-[var(--surface)] pt-3 pr-[max(1.25rem,env(safe-area-inset-right))] pl-[max(1.25rem,env(safe-area-inset-left))] shadow-[var(--shadow-float)] outline-none'
            : 'taz-dialog fixed top-1/2 left-1/2 z-50 max-h-[85dvh] w-[calc(100%-2rem)] max-w-[440px] -translate-x-1/2 -translate-y-1/2 overflow-y-auto overscroll-contain rounded-[20px] border border-[var(--hairline)] bg-[var(--surface)] p-5 shadow-[var(--shadow-float)] outline-none'
        "
      >
        <div
          v-if="props.sheet"
          aria-hidden="true"
          class="mx-auto mb-3 h-1 w-10 rounded-full bg-[var(--hairline)]"
        />
        <div class="mb-3 flex items-start justify-between gap-3">
          <div>
            <DialogTitle class="text-lg font-bold text-[var(--text)]">
              {{ props.title }}
            </DialogTitle>
            <DialogDescription v-if="props.description" class="mt-1 text-sm text-[var(--muted)]">
              {{ props.description }}
            </DialogDescription>
          </div>
          <DialogClose
            :aria-label="t('app.close')"
            class="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-[var(--muted)] hover:bg-[var(--hairline)]/50"
          >
            <IconX class="h-5 w-5" />
          </DialogClose>
        </div>
        <slot />
      </DialogContent>
    </DialogPortal>
  </DialogRoot>
</template>
