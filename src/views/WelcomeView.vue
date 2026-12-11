<script setup lang="ts">
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute, useRouter } from 'vue-router'
import IconArrowLeft from '~icons/ph/arrow-left'
import IconCheck from '~icons/ph/check'
import Badge from '@/components/ui/Badge.vue'
import Button from '@/components/ui/Button.vue'
import Card from '@/components/ui/Card.vue'
import { applyLanguage, detectInitialLang } from '@/i18n'
import { apiRequest } from '@/lib/api'
import { useSessionStore } from '@/stores/session'
import type { DailyGoal, Lang } from '@shared/types'

type Step = 'welcome' | 'language' | 'goal' | 'alias'

const { t } = useI18n()
const route = useRoute()
const router = useRouter()
const session = useSessionStore()

const step = ref<Step>(session.isAuthenticated && !session.isOnboarded ? 'goal' : 'welcome')
const selectedLang = ref<Lang>(session.user?.lang ?? detectInitialLang())
const selectedGoal = ref<DailyGoal>(session.settings?.dailyGoal ?? 30)
const submitting = ref(false)
const errorMsg = ref<string | null>(null)

const languages: { id: Lang; nativeLabel: string }[] = [
  { id: 'en', nativeLabel: 'English' },
  { id: 'am', nativeLabel: 'አማርኛ' },
  { id: 'ar', nativeLabel: 'العربية' },
]

const goals: { value: DailyGoal; key: 'light' | 'steady' | 'serious'; recommended?: boolean }[] = [
  { value: 20, key: 'light' },
  { value: 30, key: 'steady', recommended: true },
  { value: 50, key: 'serious' },
]

const redirectTarget = computed(() => {
  const raw = typeof route.query.redirect === 'string' ? route.query.redirect : '/'
  return raw.startsWith('/') ? raw : '/'
})

async function selectLanguage(lang: Lang): Promise<void> {
  selectedLang.value = lang
  await applyLanguage(lang)
}

async function handleGoalNext(): Promise<void> {
  submitting.value = true
  errorMsg.value = null
  try {
    if (!session.isAuthenticated) {
      await session.startGuest(selectedLang.value)
    }
    await session.updateSettings({ daily_goal: selectedGoal.value })
    step.value = 'alias'
  } catch (err) {
    errorMsg.value = err instanceof Error ? err.message : t('errors.generic')
  } finally {
    submitting.value = false
  }
}

async function handleEnterApp(goToSettings = false): Promise<void> {
  submitting.value = true
  errorMsg.value = null
  try {
    await session.updateProfile({ onboarded: true })
    await router.replace(goToSettings ? '/settings' : redirectTarget.value)
  } catch (err) {
    errorMsg.value = err instanceof Error ? err.message : t('errors.generic')
  } finally {
    submitting.value = false
  }
}

async function startQuranAuth(): Promise<void> {
  submitting.value = true
  errorMsg.value = null
  try {
    const res = await apiRequest<{ url: string }>('/auth/quran/start?json=1')
    window.location.href = res.url
  } catch (err) {
    errorMsg.value = err instanceof Error ? err.message : t('errors.generic')
    submitting.value = false
  }
}
</script>

<template>
  <div class="flex min-h-[calc(100svh-2rem)] flex-col justify-center py-6">
    <div v-if="step === 'welcome'" class="space-y-6">
      <div class="flex flex-wrap items-center justify-between gap-2">
        <div class="flex items-center gap-2.5">
          <svg
            aria-hidden="true"
            viewBox="0 0 40 40"
            class="h-9 w-9 shrink-0 text-[var(--accent)]"
            fill="none"
          >
            <circle
              cx="20"
              cy="20"
              r="17"
              stroke="currentColor"
              stroke-width="2.5"
              opacity="0.25"
            />
            <circle
              cx="20"
              cy="20"
              r="12"
              stroke="currentColor"
              stroke-width="2.5"
              opacity="0.55"
            />
            <path
              d="M20 11c4.5 2.5 6.5 6.8 4.8 11.2-3.8 1-8.1-0.6-9.8-4.4 0-3.2 2-5.4 5-6.8Z"
              fill="currentColor"
            />
          </svg>
          <span class="text-xl font-bold tracking-tight">{{ t('welcome.title') }}</span>
        </div>

        <div class="flex flex-wrap items-center gap-1">
          <button
            v-for="lang in languages"
            :key="lang.id"
            type="button"
            class="inline-flex min-h-[44px] items-center rounded-full border px-2.5 text-xs font-semibold transition-colors"
            :class="
              selectedLang === lang.id
                ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
                : 'border-[var(--hairline)] bg-[var(--surface)] text-[var(--muted)]'
            "
            @click="selectLanguage(lang.id)"
          >
            {{ lang.nativeLabel }}
          </button>
        </div>
      </div>

      <Card class="lattice-bg space-y-5 p-6">
        <div class="space-y-2">
          <h1 class="text-[28px] leading-tight font-bold tracking-tight">
            {{ t('app.tagline') }}
          </h1>
          <p class="text-base text-[var(--muted)]">
            {{ t('welcome.subtitle') }}
          </p>
        </div>

        <div class="space-y-2.5 pt-2">
          <Button block size="lg" @click="step = 'language'">
            {{ t('welcome.tryNow') }}
          </Button>
          <Button
            v-if="session.flags.quranId"
            variant="secondary"
            block
            size="lg"
            :disabled="submitting"
            @click="startQuranAuth"
          >
            {{ t('welcome.continueQuran') }}
          </Button>
        </div>
      </Card>
    </div>

    <div v-else-if="step === 'language'" class="space-y-4">
      <button
        type="button"
        :aria-label="t('app.back')"
        class="inline-flex h-11 w-11 items-center justify-center rounded-full text-[var(--text)] hover:bg-[var(--hairline)]/60"
        @click="step = 'welcome'"
      >
        <IconArrowLeft class="h-5 w-5 rtl:rotate-180" />
      </button>

      <Card class="space-y-4 p-5">
        <h1 class="text-[22px] font-bold">{{ t('welcome.pickLanguage') }}</h1>
        <div class="space-y-2.5">
          <button
            v-for="lang in languages"
            :key="lang.id"
            type="button"
            class="flex min-h-[52px] w-full items-center justify-between rounded-[14px] border px-4 py-3 text-start font-semibold transition-colors"
            :class="
              selectedLang === lang.id
                ? 'border-[var(--accent)] bg-[var(--accent)]/10 text-[var(--text)]'
                : 'border-[var(--hairline)] bg-[var(--bg)] text-[var(--text)]'
            "
            @click="selectLanguage(lang.id)"
          >
            <span>{{ lang.nativeLabel }}</span>
            <IconCheck v-if="selectedLang === lang.id" class="h-5 w-5 text-[var(--accent)]" />
          </button>
        </div>

        <Button block size="lg" @click="step = 'goal'">
          {{ t('app.continue') }}
        </Button>
      </Card>
    </div>

    <div v-else-if="step === 'goal'" class="space-y-4">
      <button
        v-if="!session.isAuthenticated"
        type="button"
        :aria-label="t('app.back')"
        class="inline-flex h-11 w-11 items-center justify-center rounded-full text-[var(--text)] hover:bg-[var(--hairline)]/60"
        @click="step = 'language'"
      >
        <IconArrowLeft class="h-5 w-5 rtl:rotate-180" />
      </button>

      <Card class="space-y-4 p-5">
        <div>
          <h1 class="text-[22px] font-bold">{{ t('welcome.pickGoal') }}</h1>
          <p class="mt-1 text-sm text-[var(--muted)]">{{ t('welcome.goalSubtitle') }}</p>
        </div>

        <div class="space-y-2.5">
          <button
            v-for="goal in goals"
            :key="goal.value"
            type="button"
            class="flex min-h-[56px] w-full items-center justify-between gap-2 rounded-[14px] border px-4 py-3 text-start transition-colors"
            :class="
              selectedGoal === goal.value
                ? 'border-[var(--accent)] bg-[var(--accent)]/10'
                : 'border-[var(--hairline)] bg-[var(--bg)]'
            "
            @click="selectedGoal = goal.value"
          >
            <div class="flex flex-wrap items-center gap-2">
              <span class="font-semibold">{{ t(`goals.${goal.key}.label`) }}</span>
              <Badge v-if="goal.recommended" tone="accent">
                {{ t('goals.steady.recommended') }}
              </Badge>
            </div>
            <span class="text-sm font-medium text-[var(--muted)] tabular-nums">
              {{ t(`goals.${goal.key}.xp`) }}
            </span>
          </button>
        </div>

        <p v-if="errorMsg" class="text-sm text-[var(--danger)]">{{ errorMsg }}</p>

        <Button block size="lg" :disabled="submitting" @click="handleGoalNext">
          {{ submitting ? t('welcome.creating') : t('app.continue') }}
        </Button>
      </Card>
    </div>

    <div v-else class="space-y-4">
      <Card class="lattice-bg space-y-4 p-6 text-center">
        <p class="text-xs font-semibold tracking-wide text-[var(--muted)] uppercase">
          {{ t('welcome.aliasHeading') }}
        </p>
        <h1 class="text-[24px] font-bold">
          {{ t('welcome.aliasCard', { name: session.user?.displayName ?? '' }) }}
        </h1>
        <p class="text-sm text-[var(--muted)]">
          {{ t('welcome.aliasHint') }}
        </p>

        <p v-if="errorMsg" class="text-sm text-[var(--danger)]">{{ errorMsg }}</p>

        <div class="space-y-2 pt-2">
          <Button block size="lg" :disabled="submitting" @click="handleEnterApp(false)">
            {{ t('welcome.enterApp') }}
          </Button>
          <Button variant="ghost" block :disabled="submitting" @click="handleEnterApp(true)">
            {{ t('welcome.changeLater') }}
          </Button>
        </div>
      </Card>
    </div>
  </div>
</template>
