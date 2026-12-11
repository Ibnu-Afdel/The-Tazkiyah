<script setup lang="ts">
import { SwitchRoot, SwitchThumb } from 'reka-ui'

interface Props {
  modelValue: boolean
  label: string
  disabled?: boolean
}

const props = withDefaults(defineProps<Props>(), {
  disabled: false,
})

const emit = defineEmits<{
  'update:modelValue': [value: boolean]
}>()
</script>

<template>
  <SwitchRoot
    :model-value="props.modelValue"
    :disabled="props.disabled"
    :aria-label="props.label"
    class="group relative inline-flex h-[44px] w-[52px] shrink-0 cursor-pointer items-center justify-center bg-transparent p-0 disabled:cursor-not-allowed disabled:opacity-50"
    @update:model-value="emit('update:modelValue', Boolean($event))"
  >
    <span
      class="relative inline-flex h-[32px] w-[52px] items-center rounded-[999px] border border-[var(--hairline)] bg-[var(--hairline)] p-0.5 transition-colors duration-[180ms] ease-[var(--ease-out)] group-data-[state=checked]:border-[var(--accent)] group-data-[state=checked]:bg-[var(--accent)]"
    >
      <SwitchThumb
        class="block h-[26px] w-[26px] rounded-full bg-white shadow-sm transition-transform duration-[180ms] ease-[var(--ease-out)] ltr:data-[state=checked]:translate-x-[20px] rtl:data-[state=checked]:-translate-x-[20px]"
      />
    </span>
  </SwitchRoot>
</template>
