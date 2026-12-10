<script setup lang="ts">
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import { onMounted, onUnmounted, ref, watch } from 'vue'
import type { IftarPublicSummary } from '@shared/types'

interface Props {
  centerLat: number
  centerLon: number
  iftars: IftarPublicSummary[]
}

const props = defineProps<Props>()
const emit = defineEmits<{ select: [iftar: IftarPublicSummary] }>()

const container = ref<HTMLDivElement | null>(null)
let map: L.Map | null = null
let layer: L.LayerGroup | null = null

function renderMarkers(): void {
  if (!map || !layer) return
  layer.clearLayers()
  for (const item of props.iftars) {
    const marker = L.circleMarker([item.areaLat, item.areaLon], {
      radius: 10,
      color: '#0B3326',
      weight: 2,
      fillColor: item.seatsLeft > 0 ? '#1F6F54' : '#6B7280',
      fillOpacity: 0.9,
    })
    marker.on('click', () => {
      emit('select', item)
    })
    marker.bindTooltip(`${item.areaName} (${item.seatsLeft})`, {
      direction: 'top',
    })
    marker.addTo(layer)
  }
}

onMounted(() => {
  if (!container.value) return
  map = L.map(container.value, {
    center: [props.centerLat, props.centerLon],
    zoom: 12,
    zoomControl: true,
  })
  L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
    attribution: '&copy; OpenStreetMap contributors',
    maxZoom: 19,
  }).addTo(map)
  layer = L.layerGroup().addTo(map)
  renderMarkers()
})

watch(
  () => [props.centerLat, props.centerLon] as const,
  ([lat, lon]) => {
    map?.setView([lat, lon], 12)
  },
)

watch(
  () => props.iftars,
  () => {
    renderMarkers()
  },
  { deep: true },
)

onUnmounted(() => {
  map?.remove()
  map = null
  layer = null
})
</script>

<template>
  <div
    ref="container"
    class="relative isolate z-0 h-72 w-full overflow-hidden rounded-[16px] border border-[var(--hairline)]"
  />
</template>
