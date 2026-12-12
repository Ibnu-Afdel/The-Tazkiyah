<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { toast } from 'vue-sonner'
import IconCheck from '~icons/ph/check'
import IconMinus from '~icons/ph/minus'
import IconPlus from '~icons/ph/plus'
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

// Taps change the numbers at once; saving follows behind and sends only the latest numbers.
let lastSaved: QadaSummary = { ...qada.value }
let inFlight = false
let changedWhileSaving = false

watch(
  () => props.initial,
  (val) => {
    if (!val || inFlight) return
    qada.value = { ...val }
    lastSaved = { ...val }
  },
)

onMounted(async () => {
  if (props.initial) return
  try {
    qada.value = await apiRequest<QadaSummary>('/qada')
    lastSaved = { ...qada.value }
  } catch {
    // Offline fallback preserves default zeros
  }
})

const remaining = computed(() => Math.max(0, qada.value.owed - qada.value.done))

async function save(): Promise<void> {
  if (inFlight) {
    changedWhileSaving = true
    return
  }
  inFlight = true
  try {
    do {
      changedWhileSaving = false
      lastSaved = await apiRequest<QadaSummary>('/qada', { method: 'PUT', body: { ...qada.value } })
    } while (changedWhileSaving)
    qada.value = { ...lastSaved }
    emit('updated', lastSaved)
  } catch {
    qada.value = { ...lastSaved }
    toast.error(t('ramadan.qadaSaveFailed'))
  } finally {
    inFlight = false
  }
}

function adjustOwed(delta: number): void {
  const owed = Math.max(0, Math.min(365, qada.value.owed + delta))
  qada.value = { owed, done: Math.min(owed, qada.value.done) }
  void save()
}

function adjustDone(delta: number): void {
  const done = Math.max(0, Math.min(qada.value.owed, qada.value.done + delta))
  qada.value = { ...qada.value, done }
  void save()
}
</script>

<template>
  <Card class="space-y-3">
    <div class="flex items-start justify-between gap-2">
      <div class="min-w-0">
        <h2 class="text-base font-bold text-[var(--text)]">{{ t('ramadan.qadaTitle') }}</h2>
        <p class="mt-0.5 text-xs text-[var(--muted)] tabular-nums">
          {{
            remaining === 0 && qada.owed > 0
              ? t('ramadan.qadaAllDone')
              : t('ramadan.qadaRemaining', { remaining })
          }}
        </p>
      </div>
      <Badge :tone="remaining === 0 && qada.owed > 0 ? 'accent' : 'neutral'" class="shrink-0">
        <span dir="ltr" class="tabular-nums">{{ qada.done }} / {{ qada.owed }}</span>
      </Badge>
    </div>

    <Progress
      v-if="qada.owed > 0"
      :value="qada.done"
      :max="qada.owed"
      :label="t('ramadan.qadaTitle')"
    />

    <!-- Clean grouped stepper rows that never break on small screens -->
    <div
      class="divide-y divide-[var(--hairline)] overflow-hidden rounded-[14px] border border-[var(--hairline)] bg-[var(--bg)]"
    >
      <div class="flex min-h-[54px] items-center justify-between gap-2 px-3 py-2">
        <span class="min-w-0 truncate text-sm font-medium text-[var(--text)]">
          {{ t('ramadan.qadaOwed') }}
        </span>
        <div class="flex shrink-0 items-center gap-1.5">
          <Button
            size="sm"
            variant="secondary"
            :aria-label="t('ramadan.qadaSubOwed')"
            :disabled="!session.online || qada.owed === 0"
            @click="adjustOwed(-1)"
          >
            <IconMinus class="h-4 w-4" />
          </Button>
          <span class="w-8 text-center text-sm font-bold tabular-nums text-[var(--text)]">
            {{ qada.owed }}
          </span>
          <Button
            size="sm"
            variant="secondary"
            :aria-label="t('ramadan.qadaAddOwed')"
            :disabled="!session.online || qada.owed >= 365"
            @click="adjustOwed(1)"
          >
            <IconPlus class="h-4 w-4" />
          </Button>
        </div>
      </div>

      <div class="flex min-h-[54px] items-center justify-between gap-2 px-3 py-2">
        <span class="min-w-0 truncate text-sm font-medium text-[var(--text)]">
          {{ t('ramadan.qadaDone') }}
        </span>
        <div class="flex shrink-0 items-center gap-1.5">
          <Button
            size="sm"
            variant="secondary"
            :aria-label="t('ramadan.qadaUndoDone')"
            :disabled="!session.online || qada.done === 0"
            @click="adjustDone(-1)"
          >
            <IconMinus class="h-4 w-4" />
          </Button>
          <span class="w-8 text-center text-sm font-bold tabular-nums text-[var(--text)]">
            {{ qada.done }}
          </span>
          <Button
            size="sm"
            variant="secondary"
            :aria-label="t('ramadan.qadaMarkDone')"
            :disabled="!session.online || remaining === 0"
            @click="adjustDone(1)"
          >
            <IconPlus class="h-4 w-4" />
          </Button>
        </div>
      </div>
    </div>

    <Button v-if="remaining > 0" block size="sm" :disabled="!session.online" @click="adjustDone(1)">
      <IconCheck class="h-4 w-4" />
      <span>{{ t('ramadan.qadaMarkDone') }}</span>
    </Button>
  </Card>
</template>
