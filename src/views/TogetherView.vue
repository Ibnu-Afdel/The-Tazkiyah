<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import Card from '@/components/ui/Card.vue'

const { t } = useI18n()
</script>

<template>
  <div class="space-y-4">
    <h1 class="text-[22px] font-bold">{{ t('together.title') }}</h1>
    <Card>
      <p class="text-sm text-[var(--muted)]">{{ t('together.placeholder') }}</p>
    </Card>
  </div>
</template>
