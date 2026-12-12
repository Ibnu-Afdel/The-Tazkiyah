<script setup lang="ts">
// Today's check-in. Each prayer is recorded when it is prayed; the XP comes once all five are in.
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { toast } from 'vue-sonner'
import IconCheck from '~icons/ph/check'
import { checkinComplete, isPrayer, nextPrayer, PRAYERS, recordedPrayers } from '@shared/checkin'
import { CHECKIN_HABITS } from '@shared/constants'
import type { CheckinResponse } from '@shared/types'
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
const selected = ref<string[]>([])
let queue: Promise<void> = Promise.resolve()

const otherHabits = CHECKIN_HABITS.filter((h) => !isPrayer(h))
const complete = computed(() => checkinComplete(selected.value))
const next = computed(() => nextPrayer(selected.value))
const prayedCount = computed(() => recordedPrayers(selected.value).length)

watch(
  () => props.open,
  (isOpen) => {
    if (isOpen) selected.value = [...(session.today?.checkinHabits ?? [])]
  },
  { immediate: true },
)

/** Saves in order, one request at a time; on failure the sheet shows what the server has. */
function save(habits: string[]): void {
  selected.value = habits
  queue = queue.then(async () => {
    try {
      const res = await apiRequest<CheckinResponse>('/checkin', {
        method: 'POST',
        body: { habits },
      })
      if (session.today) {
        session.today.checkinHabits = res.habits
        session.today.checkinDone = res.complete
      }
      if (res.result) {
        session.applyXpResult(res.result)
        toast.success(t('today.checkinPrayerNote'))
      }
    } catch {
      selected.value = [...(session.today?.checkinHabits ?? [])]
      toast.error(t('today.checkinSaveFailed'))
    }
  })
}

function toggle(habit: string): void {
  if (complete.value && isPrayer(habit)) return
  save(
    selected.value.includes(habit)
      ? selected.value.filter((h) => h !== habit)
      : [...selected.value, habit],
  )
}

function recordNext(): void {
  if (next.value) save([...selected.value, next.value])
}
</script>

<template>
  <Dialog
    :open="props.open"
    :sheet="true"
    :title="t('today.checkinTitle')"
    :description="t('today.checkinSheetNote')"
    @update:open="emit('update:open', $event)"
  >
    <div class="space-y-5">
      <section class="space-y-2.5">
        <div class="flex items-baseline justify-between">
          <h3 class="text-sm font-semibold text-[var(--text)]">{{ t('today.checkinPrayers') }}</h3>
          <span
            class="text-xs font-semibold tabular-nums"
            :class="complete ? 'text-[var(--accent)]' : 'text-[var(--muted)]'"
          >
            {{ t('today.checkinPrayersCount', { n: prayedCount }) }}
          </span>
        </div>
        <div class="grid grid-cols-5 gap-1.5">
          <button
            v-for="p in PRAYERS"
            :key="p"
            type="button"
            :aria-pressed="selected.includes(p)"
            :disabled="complete"
            class="press-row flex min-h-[64px] flex-col items-center justify-center gap-1.5 rounded-[14px] border px-1 py-2 text-xs font-medium transition-colors disabled:cursor-default"
            :class="
              selected.includes(p)
                ? 'border-[var(--accent)] bg-[var(--accent)]/10 text-[var(--text)]'
                : 'border-[var(--hairline)] bg-[var(--bg)] text-[var(--text)]'
            "
            @click="toggle(p)"
          >
            <span
              class="flex h-6 w-6 items-center justify-center rounded-full border transition-[background-color,border-color] duration-150"
              :class="
                selected.includes(p)
                  ? 'border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-fg)]'
                  : 'border-[var(--hairline)] bg-[var(--surface)]'
              "
            >
              <IconCheck v-if="selected.includes(p)" class="taz-pop h-3.5 w-3.5" />
            </span>
            <span class="leading-tight">{{ t(`today.habits.${p}`) }}</span>
          </button>
        </div>
        <Button v-if="next" block size="lg" @click="recordNext">
          {{ t('today.checkinRecordPrayer', { prayer: t(`today.habits.${next}`) }) }}
        </Button>
        <p
          v-else
          class="rounded-[14px] bg-[var(--accent-soft)] px-3 py-2.5 text-center text-sm font-semibold text-[var(--accent)]"
        >
          {{ t('today.checkinAllPrayers') }}
        </p>
      </section>

      <section class="space-y-2">
        <h3 class="text-sm font-semibold text-[var(--text)]">{{ t('today.checkinOther') }}</h3>
        <button
          v-for="habit in otherHabits"
          :key="habit"
          type="button"
          :aria-pressed="selected.includes(habit)"
          class="flex min-h-[48px] w-full items-center justify-between gap-3 rounded-[14px] border px-4 py-2.5 text-start transition-colors"
          :class="
            selected.includes(habit)
              ? 'border-[var(--accent)] bg-[var(--accent)]/10 text-[var(--text)]'
              : 'border-[var(--hairline)] bg-[var(--bg)] text-[var(--text)]'
          "
          @click="toggle(habit)"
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
      </section>
    </div>
  </Dialog>
</template>
