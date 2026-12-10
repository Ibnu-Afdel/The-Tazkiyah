<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import IconShieldCheck from '~icons/ph/shield-check'
import Button from '@/components/ui/Button.vue'
import Dialog from '@/components/ui/Dialog.vue'

interface Props {
  open: boolean
}

const props = defineProps<Props>()
const emit = defineEmits<{
  'update:open': [value: boolean]
  acknowledged: []
}>()

const { t } = useI18n()

function acknowledge(): void {
  if (typeof localStorage !== 'undefined') {
    localStorage.setItem('tazkiyah_safety_tips_seen_v1', '1')
  }
  emit('update:open', false)
  emit('acknowledged')
}
</script>

<template>
  <Dialog
    :open="props.open"
    :title="t('iftar.safety.title')"
    :description="t('iftar.safety.body')"
    @update:open="emit('update:open', $event)"
  >
    <div class="mt-3 space-y-3">
      <ul class="space-y-2 text-sm text-[var(--text)]">
        <li class="flex items-start gap-2.5">
          <IconShieldCheck class="mt-0.5 h-4 w-4 shrink-0 text-[var(--accent)]" />
          <span>{{ t('iftar.safety.tip1') }}</span>
        </li>
        <li class="flex items-start gap-2.5">
          <IconShieldCheck class="mt-0.5 h-4 w-4 shrink-0 text-[var(--accent)]" />
          <span>{{ t('iftar.safety.tip2') }}</span>
        </li>
        <li class="flex items-start gap-2.5">
          <IconShieldCheck class="mt-0.5 h-4 w-4 shrink-0 text-[var(--accent)]" />
          <span>{{ t('iftar.safety.tip3') }}</span>
        </li>
        <li class="flex items-start gap-2.5">
          <IconShieldCheck class="mt-0.5 h-4 w-4 shrink-0 text-[var(--accent)]" />
          <span>{{ t('iftar.safety.tip4') }}</span>
        </li>
      </ul>

      <Button block @click="acknowledge">
        {{ t('iftar.safety.agree') }}
      </Button>
    </div>
  </Dialog>
</template>
