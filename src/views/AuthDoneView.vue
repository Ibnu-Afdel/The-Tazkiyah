<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute, useRouter } from 'vue-router'
import type { GuestAuthResponse } from '@shared/types'
import Button from '@/components/ui/Button.vue'
import Card from '@/components/ui/Card.vue'
import Skeleton from '@/components/ui/Skeleton.vue'
import { apiRequest, setStoredToken } from '@/lib/api'
import { useSessionStore } from '@/stores/session'

const { t } = useI18n()
const route = useRoute()
const router = useRouter()
const session = useSessionStore()

const errorMsg = ref('')

onMounted(async () => {
  const err = typeof route.query.error === 'string' ? route.query.error : ''
  const code = typeof route.query.code === 'string' ? route.query.code : ''

  if (err || !code) {
    errorMsg.value = t('settings.quranAuthFailed')
    return
  }

  try {
    const auth = await apiRequest<GuestAuthResponse>('/auth/quran/finish', {
      method: 'POST',
      body: JSON.stringify({ code }),
    })
    setStoredToken(auth.token)
    await session.refreshSession()
    await router.replace(session.isOnboarded ? '/settings' : '/welcome')
  } catch {
    errorMsg.value = t('settings.quranAuthFailed')
  }
})
</script>

<template>
  <div class="flex min-h-[calc(100dvh-2rem)] flex-col justify-center py-6">
    <Skeleton v-if="!errorMsg" class="h-44 w-full rounded-[20px]" />
    <Card v-else class="space-y-4 text-center">
      <p class="text-sm font-semibold text-[var(--danger)]">{{ errorMsg }}</p>
      <Button block @click="router.replace('/welcome')">{{ t('app.continue') }}</Button>
    </Card>
  </div>
</template>
