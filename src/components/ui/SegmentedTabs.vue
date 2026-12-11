<script setup lang="ts" generic="T extends string | number">
export interface SegmentOption<V extends string | number = string> {
  value: V
  label: string
  dot?: boolean
}

const props = withDefaults(
  defineProps<{
    modelValue: T
    options: SegmentOption<T>[]
    ariaLabel?: string
  }>(),
  {
    ariaLabel: undefined,
  },
)

const emit = defineEmits<{
  'update:modelValue': [value: T]
}>()
</script>

<template>
  <div
    role="group"
    :aria-label="props.ariaLabel"
    class="grid gap-1 rounded-[16px] border border-[var(--hairline)] bg-[var(--bg)] p-1"
    :style="{ gridTemplateColumns: `repeat(${Math.max(1, props.options.length)}, minmax(0, 1fr))` }"
  >
    <button
      v-for="opt in props.options"
      :key="String(opt.value)"
      type="button"
      :aria-pressed="props.modelValue === opt.value"
      class="press-row relative flex min-h-[44px] items-center justify-center gap-1 rounded-[12px] border px-1.5 text-[11px] font-semibold transition-colors min-[370px]:gap-1.5 min-[370px]:px-2 min-[370px]:text-xs sm:text-sm"
      :class="
        props.modelValue === opt.value
          ? 'border-[var(--hairline)] bg-[var(--surface)] text-[var(--text)] shadow-xs'
          : 'border-transparent text-[var(--muted)] hover:text-[var(--text)]'
      "
      @click="emit('update:modelValue', opt.value)"
    >
      <span class="truncate">{{ opt.label }}</span>
      <span
        v-if="opt.dot"
        aria-hidden="true"
        class="h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--gold)]"
      />
    </button>
  </div>
</template>
