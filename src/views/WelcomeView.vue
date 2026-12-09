<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import { useRoute, useRouter } from 'vue-router'
import Button from '@/components/ui/Button.vue'
import Card from '@/components/ui/Card.vue'
import { detectInitialLang } from '@/i18n'
import { useSessionStore } from '@/stores/session'

const { t } = useI18n()
const route = useRoute()
const router = useRouter()
const session = useSessionStore()

async function quickStart(): Promise<void> {
  await session.startGuest(detectInitialLang())
  await session.finishOnboarding(30)
  const redirect = typeof route.query.redirect === 'string' ? route.query.redirect : '/'
  await router.replace(redirect.startsWith('/') ? redirect : '/')
}
</script>

<template>
  <div class="flex min-h-[calc(100dvh-4rem)] flex-col justify-center space-y-6">
    <Card class="space-y-4">
      <h1 class="text-[28px] font-bold tracking-tight">{{ t('welcome.title') }}</h1>
      <p class="text-base text-[var(--muted)]">{{ t('welcome.subtitle') }}</p>
      <Button block size="lg" :disabled="session.loading" @click="quickStart">
        {{ t('welcome.tryNow') }}
      </Button>
    </Card>
  </div>
</template>
