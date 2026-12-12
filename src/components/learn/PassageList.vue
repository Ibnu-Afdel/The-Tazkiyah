<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import IconArrowSquareOut from '~icons/ph/arrow-square-out'
import type { LearnMorePassage } from '@shared/types'
import Badge from '@/components/ui/Badge.vue'

defineProps<{ summary: string | null; passages: LearnMorePassage[] }>()
const { t } = useI18n()
</script>

<template>
  <div class="space-y-3">
    <div v-if="summary" class="space-y-1.5 rounded-[10px] bg-[var(--accent)]/8 p-2.5">
      <Badge tone="accent">{{ t('learn.aiSummaryBadge') }}</Badge>
      <p dir="auto" class="text-xs leading-relaxed text-[var(--text)]">{{ summary }}</p>
    </div>

    <div class="space-y-2">
      <div
        v-for="passage in passages"
        :key="passage.id"
        class="space-y-1 border-b border-[var(--hairline)] pb-2 last:border-b-0 last:pb-0"
      >
        <p dir="auto" class="text-xs leading-relaxed text-[var(--text)]">{{ passage.text }}</p>
        <div class="flex items-center justify-between gap-2 text-[11px] text-[var(--muted)]">
          <span>
            {{ passage.book }} · {{ passage.author }}
            <template v-if="passage.volume || passage.page">
              ({{ [passage.volume, passage.page].filter(Boolean).join('/') }})
            </template>
          </span>
          <a
            :href="passage.url"
            target="_blank"
            rel="noopener noreferrer"
            class="-me-2 inline-flex min-h-[44px] shrink-0 items-center gap-1 px-2 font-semibold text-[var(--accent)]"
          >
            <span>{{ t('learn.readPassage') }}</span>
            <IconArrowSquareOut class="h-3 w-3" />
          </a>
        </div>
      </div>
    </div>
  </div>
</template>
