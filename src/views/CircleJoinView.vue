<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute, useRouter } from 'vue-router'
import { toast } from 'vue-sonner'
import type { CircleDetailResponse, CircleInvitePreview } from '@shared/types'
import Badge from '@/components/ui/Badge.vue'
import Button from '@/components/ui/Button.vue'
import Card from '@/components/ui/Card.vue'
import Skeleton from '@/components/ui/Skeleton.vue'
import { ApiClientError, apiRequest } from '@/lib/api'

const { t } = useI18n()
const route = useRoute()
const router = useRouter()

const code = computed(() => String(route.params.code ?? '').trim())
const loading = ref(true)
const errorMsg = ref('')
const preview = ref<CircleInvitePreview | null>(null)
const joining = ref(false)

async function loadPreview(): Promise<void> {
  loading.value = true
  errorMsg.value = ''
  try {
    preview.value = await apiRequest<CircleInvitePreview>(
      `/circles/invite/${encodeURIComponent(code.value)}`,
    )
  } catch (err) {
    if (err instanceof ApiClientError && err.status !== 404) {
      errorMsg.value = err.message
    } else {
      errorMsg.value = t('circles.inviteInvalid')
    }
  } finally {
    loading.value = false
  }
}

async function joinCircle(): Promise<void> {
  if (joining.value || !preview.value) return
  joining.value = true
  try {
    const res = await apiRequest<{ circle: CircleDetailResponse }>('/circles/join', {
      method: 'POST',
      body: JSON.stringify({ code: code.value }),
    })
    toast.success(t('circles.joinedToast'))
    await router.replace(`/together?section=circles&circle=${res.circle.id}`)
  } catch (err) {
    toast.error(err instanceof ApiClientError ? err.message : t('circles.joinFailed'))
  } finally {
    joining.value = false
  }
}

function openCircle(): void {
  if (!preview.value) return
  void router.replace(`/together?section=circles&circle=${preview.value.id}`)
}

onMounted(() => {
  void loadPreview()
})
</script>

<template>
  <div class="space-y-4">
    <div v-if="loading" class="space-y-3">
      <Skeleton class="h-44 w-full rounded-[20px]" />
    </div>

    <Card v-else-if="errorMsg || !preview" class="space-y-3 py-6 text-center">
      <p class="text-sm font-semibold text-[var(--danger)]">
        {{ errorMsg || t('circles.inviteInvalid') }}
      </p>
      <Button variant="secondary" size="sm" @click="router.replace('/together?section=circles')">
        {{ t('circles.backToList') }}
      </Button>
    </Card>

    <Card v-else class="space-y-4">
      <div class="space-y-1.5">
        <Badge tone="accent">{{ t(`circles.purposes.${preview.purpose}`) }}</Badge>
        <h1 class="text-xl font-bold text-[var(--text)]">{{ preview.name }}</h1>
        <p class="text-xs text-[var(--muted)]">
          {{ t('circles.memberCount', preview.memberCount) }}
        </p>
      </div>

      <Button v-if="preview.alreadyMember" class="w-full" @click="openCircle">
        {{ t('circles.openBoard') }}
      </Button>
      <Button v-else-if="preview.full" class="w-full" disabled>
        {{ t('circles.fullLabel') }}
      </Button>
      <Button v-else class="w-full" :disabled="joining" @click="joinCircle">
        {{ t('circles.joinAction') }}
      </Button>
    </Card>
  </div>
</template>
