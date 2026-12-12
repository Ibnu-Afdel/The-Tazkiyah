<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'
import IconCaretRight from '~icons/ph/caret-right'
import IconCheckCircle from '~icons/ph/check-circle-fill'
import IconMoonStars from '~icons/ph/moon-stars'
import IconSun from '~icons/ph/sun-horizon'
import type { RecitationsFile } from '@shared/recitations'
import Card from '@/components/ui/Card.vue'
import {
  loadRecitations,
  loadReciteProgress,
  reciteProgress,
  useCurrentOccasion,
} from '@/lib/recite'
import { useSessionStore } from '@/stores/session'

const { t } = useI18n()
const router = useRouter()
const session = useSessionStore()
const occasion = useCurrentOccasion()
const file = ref<RecitationsFile | null>(null)

const total = computed(
  () => file.value?.occasions.find((o) => o.id === occasion.value)?.items.length ?? 0,
)
const done = computed(() => reciteProgress.value.done[occasion.value]?.length ?? 0)
const allDone = computed(() => total.value > 0 && done.value >= total.value)
const nightTime = computed(() => occasion.value === 'sleep' || occasion.value === 'night')

watch(
  () => session.dates?.localDate,
  (date) => {
    if (date) loadReciteProgress(date)
  },
  { immediate: true },
)

onMounted(async () => {
  try {
    file.value = await loadRecitations(session.contentVersion)
  } catch {
    file.value = null
  }
})
</script>

<template>
  <button
    v-if="file && total > 0"
    type="button"
    class="block w-full text-start"
    @click="router.push({ path: '/recite', query: { o: occasion } })"
  >
    <Card
      class="press-row flex items-center gap-3 transition-colors hover:border-[var(--accent)]/40"
    >
      <span
        class="flex h-10 w-10 shrink-0 items-center justify-center rounded-[12px]"
        :class="
          allDone ? 'bg-[var(--accent)] text-white' : 'bg-[var(--accent-soft)] text-[var(--accent)]'
        "
      >
        <IconCheckCircle v-if="allDone" class="h-5 w-5" />
        <IconMoonStars v-else-if="nightTime" class="h-5 w-5" />
        <IconSun v-else class="h-5 w-5" />
      </span>
      <div class="min-w-0 flex-1">
        <p class="text-sm font-semibold text-[var(--text)]">{{ t('recite.cardTitle') }}</p>
        <p class="truncate text-xs text-[var(--muted)]">
          {{ t(`recite.occasion.${occasion}`) }} ·
          {{ allDone ? t('recite.allDone') : t('recite.doneToday', { done, total }) }}
        </p>
      </div>
      <IconCaretRight class="h-4 w-4 shrink-0 text-[var(--muted)] rtl:rotate-180" />
    </Card>
  </button>
</template>
