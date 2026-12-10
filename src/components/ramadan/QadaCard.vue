<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import type { QadaSummary } from '@shared/types'
import Badge from '@/components/ui/Badge.vue'
import Button from '@/components/ui/Button.vue'
import Card from '@/components/ui/Card.vue'
import Progress from '@/components/ui/Progress.vue'
import { apiRequest } from '@/lib/api'
import { useSessionStore } from '@/stores/session'

interface Props {
  initial?: QadaSummary | null
}

const props = defineProps<Props>()
const emit = defineEmits<{ updated: [value: QadaSummary] }>()

const { t } = useI18n()
const session = useSessionStore()

const qada = ref<QadaSummary>(props.initial ?? { owed: 0, done: 0 })
const saving = ref(false)

watch(
  () => props.initial,
  (val) => {
    if (val) qada.value = { ...val }
  },
)

onMounted(async () => {
  if (props.initial) return
  try {
    qada.value = await apiRequest<QadaSummary>('/qada')
  } catch {
    // Offline fallback preserves default zeros
  }
})

const remaining = computed(() => Math.max(0, qada.value.owed - qada.value.done))

async function saveQada(patch: Partial<QadaSummary>): Promise<void> {
  if (saving.value || !session.online) return
  saving.value = true
  try {
    const res = await apiRequest<QadaSummary>('/qada', {
      method: 'PUT',
      body: patch,
    })
    qada.value = res
    emit('updated', res)
  } finally {
    saving.value = false
  }
}

async function adjustOwed(delta: number): Promise<void> {
  const nextOwed = Math.max(0, Math.min(365, qada.value.owed + delta))
  await saveQada({ owed: nextOwed })
}

async function adjustDone(delta: number): Promise<void> {
  const nextDone = Math.max(0, Math.min(qada.value.owed, qada.value.done + delta))
  await saveQada({ done: nextDone })
}
</script>

<template>
  <Card class="space-y-3">
    <div class="flex items-start justify-between gap-2">
      <div>
        <h2 class="text-base font-bold">{{ t('ramadan.qadaTitle') }}</h2>
        <p class="mt-0.5 text-xs text-[var(--muted)] tabular-nums">
          {{
            remaining === 0 && qada.owed > 0
              ? t('ramadan.qadaAllDone')
              : t('ramadan.qadaRemaining', { remaining })
          }}
        </p>
      </div>
      <Badge tone="neutral">
        <span dir="ltr">{{ qada.done }} / {{ qada.owed }}</span>
      </Badge>
    </div>

    <Progress
      v-if="qada.owed > 0"
      :value="qada.done"
      :max="qada.owed"
      :label="t('ramadan.qadaTitle')"
    />

    <div class="grid grid-cols-2 gap-2 text-xs font-semibold tabular-nums">
      <div
        class="flex items-center justify-between rounded-[12px] border border-[var(--hairline)] px-3 py-2"
      >
        <span class="text-[var(--muted)]">{{ t('ramadan.qadaOwed') }}</span>
        <span>{{ qada.owed }}</span>
      </div>
      <div
        class="flex items-center justify-between rounded-[12px] border border-[var(--hairline)] px-3 py-2"
      >
        <span class="text-[var(--muted)]">{{ t('ramadan.qadaDone') }}</span>
        <span>{{ qada.done }}</span>
      </div>
    </div>

    <div class="flex flex-wrap gap-2">
      <Button
        size="sm"
        variant="secondary"
        :disabled="saving || !session.online"
        @click="adjustOwed(1)"
      >
        {{ t('ramadan.qadaAddOwed') }}
      </Button>
      <Button
        size="sm"
        variant="ghost"
        :disabled="saving || !session.online || qada.owed === 0"
        @click="adjustOwed(-1)"
      >
        {{ t('ramadan.qadaSubOwed') }}
      </Button>
      <Button
        size="sm"
        class="ms-auto"
        :disabled="saving || !session.online || remaining === 0"
        @click="adjustDone(1)"
      >
        {{ t('ramadan.qadaMarkDone') }}
      </Button>
      <Button
        size="sm"
        variant="ghost"
        :disabled="saving || !session.online || qada.done === 0"
        @click="adjustDone(-1)"
      >
        {{ t('ramadan.qadaUndoDone') }}
      </Button>
    </div>
  </Card>
</template>
