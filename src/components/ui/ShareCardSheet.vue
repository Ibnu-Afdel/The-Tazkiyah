<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { toast } from 'vue-sonner'
import IconCopy from '~icons/ph/copy'
import IconDownloadSimple from '~icons/ph/download-simple'
import IconShareNetwork from '~icons/ph/share-network'
import Button from '@/components/ui/Button.vue'
import Dialog from '@/components/ui/Dialog.vue'
import Skeleton from '@/components/ui/Skeleton.vue'
import { renderShareCard, type ShareCardSpec } from '@/lib/shareCard'

interface Props {
  open: boolean
  spec: ShareCardSpec | null
  shareTitle: string
  shareText: string
  shareUrl: string
  fileName?: string
  copiedMessage?: string
}

const props = withDefaults(defineProps<Props>(), {
  fileName: 'tazkiyah-card.png',
  copiedMessage: undefined,
})

const emit = defineEmits<{
  'update:open': [value: boolean]
}>()

const { t } = useI18n()

const rendering = ref(false)
const blob = ref<Blob | null>(null)
const previewUrl = ref<string | null>(null)

watch(
  () => [props.open, props.spec] as const,
  async ([isOpen, spec]) => {
    if (!isOpen || !spec) {
      return
    }
    rendering.value = true
    try {
      const rendered = await renderShareCard(spec)
      blob.value = rendered.blob
      previewUrl.value = rendered.dataUrl
    } catch {
      blob.value = null
      previewUrl.value = null
    } finally {
      rendering.value = false
    }
  },
  { immediate: true },
)

const canNativeShare = computed(
  () => typeof navigator !== 'undefined' && typeof navigator.share === 'function',
)

async function shareImage(): Promise<void> {
  if (blob.value && typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
    try {
      const file = new File([blob.value], props.fileName, { type: 'image/png' })
      if (typeof navigator.canShare === 'function' && navigator.canShare({ files: [file] })) {
        await navigator.share({
          files: [file],
          title: props.shareTitle,
          text: props.shareText,
        })
        return
      }
      await navigator.share({
        title: props.shareTitle,
        text: props.shareText,
        url: props.shareUrl,
      })
      return
    } catch {
      // Cancelled or rejected; keep sheet open cleanly
    }
  }
  downloadCard()
}

function downloadCard(): void {
  if (!previewUrl.value) return
  const link = document.createElement('a')
  link.href = previewUrl.value
  link.download = props.fileName
  document.body.appendChild(link)
  link.click()
  document.body.removeChild(link)
  toast.success(t('share.downloadedToast'))
}

async function copyText(): Promise<void> {
  if (typeof navigator === 'undefined' || !navigator.clipboard) return
  await navigator.clipboard.writeText(`${props.shareText} — ${props.shareUrl}`)
  toast.success(props.copiedMessage ?? t('me.shareCopied'))
}
</script>

<template>
  <Dialog
    :open="props.open"
    :sheet="true"
    :title="t('share.title')"
    @update:open="emit('update:open', $event)"
  >
    <div class="space-y-4">
      <div class="flex justify-center">
        <Skeleton v-if="rendering || !previewUrl" class="h-[340px] w-[272px] rounded-[20px]" />
        <img
          v-else
          :src="previewUrl"
          :alt="props.shareTitle"
          class="taz-pop max-h-[50dvh] w-auto rounded-[20px] border border-[var(--hairline)] shadow-[var(--shadow-float)]"
        />
      </div>

      <div class="space-y-2">
        <Button block size="lg" :disabled="rendering || !previewUrl" @click="shareImage">
          <IconShareNetwork class="h-4.5 w-4.5" />
          <span>{{ canNativeShare ? t('share.shareImage') : t('share.downloadCard') }}</span>
        </Button>

        <div class="grid grid-cols-2 gap-2">
          <Button
            v-if="canNativeShare"
            variant="secondary"
            size="sm"
            :disabled="rendering || !previewUrl"
            @click="downloadCard"
          >
            <IconDownloadSimple class="h-4 w-4" />
            <span>{{ t('share.downloadCard') }}</span>
          </Button>
          <Button
            variant="secondary"
            size="sm"
            :class="canNativeShare ? '' : 'col-span-2'"
            @click="copyText"
          >
            <IconCopy class="h-4 w-4" />
            <span>{{ t('share.copyText') }}</span>
          </Button>
        </div>
      </div>
    </div>
  </Dialog>
</template>
