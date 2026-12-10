<script setup lang="ts">
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import type { Appearance, AsrMethod, DailyGoal, Lang, PrayerMethod } from '@shared/types'
import LocationPickerModal from '@/components/prayer/LocationPickerModal.vue'
import Button from '@/components/ui/Button.vue'
import Card from '@/components/ui/Card.vue'
import Switch from '@/components/ui/Switch.vue'
import { useSessionStore } from '@/stores/session'

const { t } = useI18n()
const session = useSessionStore()
const locationOpen = ref(false)

const languages: { id: Lang; labelKey: string }[] = [
  { id: 'en', labelKey: 'langs.en' },
  { id: 'am', labelKey: 'langs.am' },
  { id: 'ar', labelKey: 'langs.ar' },
]

const appearances: Appearance[] = ['auto', 'light', 'dark']
const goals: { value: DailyGoal; labelKey: string }[] = [
  { value: 20, labelKey: 'goals.light.label' },
  { value: 30, labelKey: 'goals.steady.label' },
  { value: 50, labelKey: 'goals.serious.label' },
]
const prayerMethods: PrayerMethod[] = ['MWL', 'UQ', 'EGY', 'KHI', 'ISNA']
const asrMethods: AsrMethod[] = ['standard', 'hanafi']

const locationLabel = computed(() => {
  const s = session.settings
  if (!s) return ''
  if (s.prayerCity) return s.prayerCity
  if (s.prayerLat !== null && s.prayerLon !== null) {
    return `${s.prayerLat.toFixed(2)}, ${s.prayerLon.toFixed(2)}`
  }
  return t('prayer.setLocation')
})

async function setLanguage(lang: Lang): Promise<void> {
  if (session.user?.lang === lang) return
  await session.updateProfile({ lang })
}

async function setAppearance(appearance: Appearance): Promise<void> {
  if (session.settings?.appearance === appearance) return
  await session.updateSettings({ appearance })
}

async function setGoal(dailyGoal: DailyGoal): Promise<void> {
  if (session.settings?.dailyGoal === dailyGoal) return
  await session.updateSettings({ daily_goal: dailyGoal })
}

async function setEthiopian(show: boolean): Promise<void> {
  await session.updateSettings({ show_ethiopian: show })
}

async function setPrayerMethod(method: PrayerMethod): Promise<void> {
  if (session.settings?.prayerMethod === method) return
  await session.updateSettings({ prayer_method: method })
}

async function setAsrMethod(asr: AsrMethod): Promise<void> {
  if (session.settings?.asrMethod === asr) return
  await session.updateSettings({ asr_method: asr })
}
</script>

<template>
  <div class="space-y-4">
    <Card class="space-y-4">
      <h2 class="text-sm font-semibold text-[var(--muted)]">{{ t('settings.appSection') }}</h2>

      <div class="space-y-2">
        <p class="text-sm font-medium">{{ t('settings.language') }}</p>
        <div class="grid grid-cols-3 gap-2">
          <button
            v-for="item in languages"
            :key="item.id"
            type="button"
            class="min-h-[44px] rounded-[14px] border px-2 py-2 text-sm font-semibold transition-colors"
            :class="
              session.user?.lang === item.id
                ? 'border-[var(--accent)] bg-[var(--accent)]/12 text-[var(--accent)]'
                : 'border-[var(--hairline)] bg-[var(--bg)] text-[var(--text)]'
            "
            @click="setLanguage(item.id)"
          >
            {{ t(item.labelKey) }}
          </button>
        </div>
      </div>

      <div class="space-y-2">
        <p class="text-sm font-medium">{{ t('settings.appearance') }}</p>
        <div class="grid grid-cols-3 gap-2">
          <button
            v-for="mode in appearances"
            :key="mode"
            type="button"
            class="min-h-[44px] rounded-[14px] border px-2 py-2 text-sm font-semibold transition-colors"
            :class="
              session.settings?.appearance === mode
                ? 'border-[var(--accent)] bg-[var(--accent)]/12 text-[var(--accent)]'
                : 'border-[var(--hairline)] bg-[var(--bg)] text-[var(--text)]'
            "
            @click="setAppearance(mode)"
          >
            {{ t(`settings.appearances.${mode}`) }}
          </button>
        </div>
      </div>
    </Card>

    <Card class="space-y-3">
      <h2 class="text-sm font-semibold text-[var(--muted)]">{{ t('settings.practiceSection') }}</h2>
      <p class="text-sm font-medium">{{ t('settings.dailyGoal') }}</p>
      <div class="grid grid-cols-3 gap-2">
        <button
          v-for="goal in goals"
          :key="goal.value"
          type="button"
          class="min-h-[44px] rounded-[14px] border px-2 py-2 text-sm font-semibold tabular-nums transition-colors"
          :class="
            session.settings?.dailyGoal === goal.value
              ? 'border-[var(--accent)] bg-[var(--accent)]/12 text-[var(--accent)]'
              : 'border-[var(--hairline)] bg-[var(--bg)] text-[var(--text)]'
          "
          @click="setGoal(goal.value)"
        >
          {{ t(goal.labelKey) }} ({{ goal.value }})
        </button>
      </div>
    </Card>

    <Card class="space-y-3">
      <h2 class="text-sm font-semibold text-[var(--muted)]">{{ t('settings.datesSection') }}</h2>
      <div class="flex items-center justify-between gap-3">
        <span class="text-sm font-medium">{{ t('settings.showEthiopian') }}</span>
        <Switch
          :model-value="Boolean(session.settings?.showEthiopian)"
          :label="t('settings.showEthiopian')"
          @update:model-value="setEthiopian"
        />
      </div>
    </Card>

    <Card class="space-y-4">
      <h2 class="text-sm font-semibold text-[var(--muted)]">{{ t('prayer.title') }}</h2>

      <div class="flex items-center justify-between gap-3">
        <div class="min-w-0">
          <p class="text-sm font-medium">{{ t('prayer.locationLabel') }}</p>
          <p class="truncate text-xs text-[var(--muted)]">{{ locationLabel }}</p>
        </div>
        <Button size="sm" variant="secondary" @click="locationOpen = true">
          {{ t('prayer.changeLocation') }}
        </Button>
      </div>

      <div class="space-y-2">
        <p class="text-sm font-medium">{{ t('prayer.methodLabel') }}</p>
        <div class="flex flex-wrap gap-2">
          <button
            v-for="m in prayerMethods"
            :key="m"
            type="button"
            class="min-h-[40px] rounded-[12px] border px-3 py-1.5 text-xs font-semibold transition-colors"
            :class="
              session.settings?.prayerMethod === m
                ? 'border-[var(--accent)] bg-[var(--accent)]/12 text-[var(--accent)]'
                : 'border-[var(--hairline)] bg-[var(--bg)] text-[var(--text)]'
            "
            @click="setPrayerMethod(m)"
          >
            {{ t(`prayer.methods.${m}`) }}
          </button>
        </div>
      </div>

      <div class="space-y-2">
        <p class="text-sm font-medium">{{ t('prayer.asrLabel') }}</p>
        <div class="grid grid-cols-2 gap-2">
          <button
            v-for="a in asrMethods"
            :key="a"
            type="button"
            class="min-h-[44px] rounded-[14px] border px-3 py-2 text-sm font-semibold transition-colors"
            :class="
              session.settings?.asrMethod === a
                ? 'border-[var(--accent)] bg-[var(--accent)]/12 text-[var(--accent)]'
                : 'border-[var(--hairline)] bg-[var(--bg)] text-[var(--text)]'
            "
            @click="setAsrMethod(a)"
          >
            {{ t(`prayer.asr.${a}`) }}
          </button>
        </div>
      </div>
    </Card>

    <LocationPickerModal v-model:open="locationOpen" />

    <Card class="space-y-2">
      <h2 class="text-sm font-semibold text-[var(--muted)]">{{ t('settings.accountSection') }}</h2>
      <p class="text-xs text-[var(--muted)]">{{ t('settings.guestHint') }}</p>
    </Card>
  </div>
</template>
