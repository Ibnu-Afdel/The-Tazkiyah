<script setup lang="ts">
import { ref } from 'vue'
import { useI18n } from 'vue-i18n'
import type { SeekerKind } from '@shared/types'
import Button from '@/components/ui/Button.vue'
import Dialog from '@/components/ui/Dialog.vue'
import { useSessionStore } from '@/stores/session'

interface Props {
  open: boolean
}

const props = defineProps<Props>()
const emit = defineEmits<{
  'update:open': [value: boolean]
  selected: [kind: SeekerKind]
}>()

const { t } = useI18n()
const session = useSessionStore()
const saving = ref(false)

async function pick(kind: SeekerKind): Promise<void> {
  if (saving.value) return
  saving.value = true
  try {
    await session.updateProfile({ seeker_kind: kind })
    emit('update:open', false)
    emit('selected', kind)
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <Dialog
    :open="props.open"
    :title="t('iftar.seeker.title')"
    :description="t('iftar.seeker.body')"
    @update:open="emit('update:open', $event)"
  >
    <div class="mt-4 grid grid-cols-2 gap-3">
      <Button variant="secondary" :disabled="saving" @click="pick('brother')">
        {{ t('iftar.seeker.brother') }}
      </Button>
      <Button variant="secondary" :disabled="saving" @click="pick('sister')">
        {{ t('iftar.seeker.sister') }}
      </Button>
    </div>
  </Dialog>
</template>
