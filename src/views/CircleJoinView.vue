<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import Card from '@/components/ui/Card.vue'

const { t } = useI18n()
</script>

<template>
  <Card>
    <p class="text-sm text-[var(--muted)]">{{ t('together.placeholder') }}</p>
  </Card>
</template>
