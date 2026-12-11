<script setup lang="ts">
import { ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { toast } from 'vue-sonner'
import IconCheck from '~icons/ph/check'
import { CHECKIN_HABITS, type CheckinHabit } from '@shared/constants'
import type { XpResult } from '@shared/types'
import Button from '@/components/ui/Button.vue'
import Dialog from '@/components/ui/Dialog.vue'
import { apiRequest } from '@/lib/api'
import { useSessionStore } from '@/stores/session'

interface Props {
  open: boolean
}

const props = defineProps<Props>()
const emit = defineEmits<{
  'update:open': [value: boolean]
}>()

const { t } = useI18n()
const session = useSessionStore()
const selected = ref<CheckinHabit[]>([])
const saving = ref(false)

function toggleHabit(habit: CheckinHabit): void {
  if (selected.value.includes(habit)) {
    selected.value = selected.value.filter((h) => h !== habit)
  } else {
    selected.value = [...selected.value, habit]
  }
}

async function submitCheckin(): Promise<void> {
  if (saving.value) return
  saving.value = true
  try {
    const res = await apiRequest<XpResult>('/checkin', {
      method: 'POST',
      body: { habits: selected.value },
    })
    session.applyXpResult(res)
    if (session.today) {
      session.today.checkinDone = true
    }
    emit('update:open', false)
    toast.success(t('today.checkinPrayerNote'))
  } catch (err) {
    toast.error(err instanceof Error ? err.message : t('errors.generic'))
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <Dialog
    :open="props.open"
    :sheet="true"
    :title="t('today.checkinTitle')"
    :description="t('today.checkinTodo')"
    @update:open="emit('update:open', $event)"
  >
    <div class="space-y-4">
      <div class="space-y-2">
        <button
          v-for="habit in CHECKIN_HABITS"
          :key="habit"
          type="button"
          class="flex min-h-[48px] w-full items-center justify-between gap-3 rounded-[14px] border px-4 py-2.5 text-start transition-colors"
          :class="
            selected.includes(habit)
              ? 'border-[var(--accent)] bg-[var(--accent)]/10 text-[var(--text)]'
              : 'border-[var(--hairline)] bg-[var(--bg)] text-[var(--text)]'
          "
          @click="toggleHabit(habit)"
        >
          <span class="text-sm font-medium">{{ t(`today.habits.${habit}`) }}</span>
          <span
            class="flex h-6 w-6 shrink-0 items-center justify-center rounded-full border transition-[background-color,border-color,transform] duration-150 ease-[var(--ease-out)]"
            :class="
              selected.includes(habit)
                ? 'scale-105 border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-fg)]'
                : 'border-[var(--hairline)] bg-[var(--surface)]'
            "
          >
            <IconCheck v-if="selected.includes(habit)" class="taz-pop h-3.5 w-3.5" />
          </span>
        </button>
      </div>

      <p class="text-center text-xs text-[var(--muted)]">
        {{ t('today.checkinPrayerNote') }}
      </p>

      <Button block size="lg" :disabled="saving" @click="submitCheckin">
        {{ t('today.checkinSubmit') }}
      </Button>
    </div>
  </Dialog>
</template>
