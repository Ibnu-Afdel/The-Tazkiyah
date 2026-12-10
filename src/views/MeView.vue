<script setup lang="ts">
import { ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'
import IconFlameFill from '~icons/ph/flame-fill'
import IconGear from '~icons/ph/gear'
import QadaCard from '@/components/ramadan/QadaCard.vue'
import Badge from '@/components/ui/Badge.vue'
import Button from '@/components/ui/Button.vue'
import Card from '@/components/ui/Card.vue'
import Dialog from '@/components/ui/Dialog.vue'
import { useSessionStore } from '@/stores/session'

const { t } = useI18n()
const router = useRouter()
const session = useSessionStore()
const confirmDelete = ref(false)
const deleting = ref(false)

async function handleSignOut(): Promise<void> {
  await session.logout()
  await router.replace({ name: 'welcome' })
}

async function handleDelete(): Promise<void> {
  deleting.value = true
  try {
    await session.deleteAccount()
    confirmDelete.value = false
    await router.replace({ name: 'welcome' })
  } finally {
    deleting.value = false
  }
}
</script>

<template>
  <div class="space-y-4">
    <div class="flex items-center justify-between gap-3">
      <h1 class="text-[22px] font-bold">{{ t('me.title') }}</h1>
      <RouterLink
        to="/settings"
        :aria-label="t('me.settings')"
        class="inline-flex h-11 w-11 items-center justify-center rounded-full border border-[var(--hairline)] bg-[var(--surface)] text-[var(--text)]"
      >
        <IconGear class="h-5 w-5" />
      </RouterLink>
    </div>

    <Card class="space-y-2">
      <div class="flex items-center justify-between gap-2">
        <p class="text-lg font-bold">{{ session.user?.displayName }}</p>
        <Badge tone="gold">{{ t('me.level', { level: session.stats?.level ?? 1 }) }}</Badge>
      </div>
      <p class="text-sm text-[var(--muted)] tabular-nums">
        {{ t('me.xpTotal', { xp: session.stats?.xpTotal ?? 0 }) }}
      </p>
      <div class="flex flex-wrap gap-2 pt-1">
        <Badge tone="flame">
          <IconFlameFill class="h-3.5 w-3.5" />
          <span>{{ t('today.streak', { count: session.stats?.streakCurrent ?? 0 }) }}</span>
        </Badge>
        <Badge>{{ t('me.freezes', session.stats?.freezes ?? 0) }}</Badge>
      </div>
    </Card>

    <QadaCard />

    <div class="space-y-2">
      <Button variant="secondary" block @click="handleSignOut">
        {{ t('me.signOut') }}
      </Button>
      <Button variant="ghost" block class="text-[var(--danger)]" @click="confirmDelete = true">
        {{ t('me.deleteAccount') }}
      </Button>
    </div>

    <Dialog
      v-model:open="confirmDelete"
      :title="t('me.deleteConfirmTitle')"
      :description="t('me.deleteConfirmBody')"
    >
      <div class="mt-4 flex flex-col gap-2 sm:flex-row sm:justify-end">
        <Button variant="secondary" @click="confirmDelete = false">
          {{ t('app.cancel') }}
        </Button>
        <Button variant="danger" :disabled="deleting" @click="handleDelete">
          {{ t('me.deleteConfirmAction') }}
        </Button>
      </div>
    </Dialog>
  </div>
</template>
