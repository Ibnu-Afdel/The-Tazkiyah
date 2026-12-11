<script setup lang="ts">
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import IconCheck from '~icons/ph/check'
import IconCrosshair from '~icons/ph/crosshair'
import { CITIES, type CityPreset } from '@shared/cities'
import Button from '@/components/ui/Button.vue'
import Dialog from '@/components/ui/Dialog.vue'

interface Props {
  open: boolean
  selectedLabel?: string
  locating?: boolean
  locationError?: string
  showUseLocation?: boolean
}

const props = withDefaults(defineProps<Props>(), {
  selectedLabel: undefined,
  locating: false,
  locationError: '',
  showUseLocation: true,
})

const emit = defineEmits<{
  'update:open': [value: boolean]
  select: [city: CityPreset]
  'use-location': []
}>()

const { t } = useI18n()
const search = ref('')

const filteredCities = computed(() => {
  const q = search.value.trim().toLowerCase()
  if (!q) return CITIES
  return CITIES.filter(
    (c) => c.name.toLowerCase().includes(q) || c.country.toLowerCase().includes(q),
  )
})

function handleSelect(city: CityPreset): void {
  emit('select', city)
  emit('update:open', false)
  search.value = ''
}
</script>

<template>
  <Dialog
    :open="props.open"
    :sheet="true"
    :title="t('iftar.nearby.pickCityInstead')"
    @update:open="emit('update:open', $event)"
  >
    <div class="space-y-3">
      <Button
        v-if="props.showUseLocation"
        block
        size="sm"
        variant="secondary"
        :disabled="props.locating"
        @click="emit('use-location')"
      >
        <IconCrosshair class="h-4 w-4 text-[var(--accent)]" />
        <span>{{ props.locating ? t('prayer.locating') : t('prayer.useMyLocation') }}</span>
      </Button>

      <p
        v-if="props.locationError"
        class="rounded-[12px] bg-[var(--sand)] px-3 py-2 text-xs text-[var(--danger)]"
      >
        {{ props.locationError }}
      </p>

      <input
        v-model="search"
        type="search"
        enterkeyhint="search"
        autocorrect="off"
        :placeholder="t('prayer.searchCity')"
        :aria-label="t('prayer.searchCity')"
        class="min-h-[44px] w-full rounded-[12px] border border-[var(--hairline)] bg-[var(--bg)] px-3 text-base text-[var(--text)] focus-visible:border-[var(--accent)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]/25"
      />

      <div class="max-h-64 divide-y divide-[var(--hairline)] overflow-y-auto overscroll-contain">
        <button
          v-for="city in filteredCities"
          :key="city.id"
          type="button"
          class="press-row flex min-h-[46px] w-full items-center justify-between gap-2 px-2 py-2 text-start text-sm font-medium"
          :class="
            props.selectedLabel === city.name
              ? 'font-semibold text-[var(--accent)]'
              : 'text-[var(--text)]'
          "
          @click="handleSelect(city)"
        >
          <span class="min-w-0 truncate">{{ city.name }}</span>
          <span class="flex shrink-0 items-center gap-2 text-xs text-[var(--muted)]">
            <span>{{ city.country }}</span>
            <IconCheck
              v-if="props.selectedLabel === city.name"
              class="h-4 w-4 text-[var(--accent)]"
            />
          </span>
        </button>
      </div>
    </div>
  </Dialog>
</template>
