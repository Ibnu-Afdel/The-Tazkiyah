<script setup lang="ts">
// The Tazkiyah logo mark (the two leaves) on its own dark tile, so the white leaf reads on
// light and dark themes alike. Same mark as the Telegram app.
import markTileUrl from '@/assets/brand/mark-tile.webp'

const props = withDefaults(defineProps<{ size?: number }>(), { size: 36 })
</script>

<template>
  <img
    :src="markTileUrl"
    alt=""
    aria-hidden="true"
    :width="props.size"
    :height="props.size"
    class="shrink-0 rounded-[28%]"
    decoding="async"
  />
</template>
