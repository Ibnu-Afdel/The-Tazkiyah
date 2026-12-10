<script setup lang="ts">
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import { onMounted, onUnmounted, ref, watch } from 'vue'

interface Props {
  lat: number
  lon: number
  zoom?: number
  interactive?: boolean
  heightClass?: string
}

const props = withDefaults(defineProps<Props>(), {
  zoom: 12,
  interactive: true,
  heightClass: 'h-56',
})

const emit = defineEmits<{
  'update:coords': [coords: { lat: number; lon: number }]
}>()

const container = ref<HTMLDivElement | null>(null)
let map: L.Map | null = null
let marker: L.CircleMarker | null = null

onMounted(() => {
  if (!container.value) return
  map = L.map(container.value, {
    center: [props.lat, props.lon],
    zoom: props.zoom,
    zoomControl: true,
  })

  L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
    attribution: '&copy; OpenStreetMap contributors',
    maxZoom: 19,
  }).addTo(map)

  marker = L.circleMarker([props.lat, props.lon], {
    radius: 9,
    color: '#0B3326',
    weight: 2.5,
    fillColor: '#2E7D60',
    fillOpacity: 0.9,
  }).addTo(map)

  if (props.interactive) {
    map.on('click', (e: L.LeafletMouseEvent) => {
      const { lat, lng } = e.latlng
      marker?.setLatLng([lat, lng])
      emit('update:coords', { lat, lon: lng })
    })
  }
})

watch(
  () => [props.lat, props.lon] as const,
  ([lat, lon]) => {
    marker?.setLatLng([lat, lon])
    map?.panTo([lat, lon])
  },
)

onUnmounted(() => {
  map?.remove()
  map = null
  marker = null
})
</script>

<template>
  <div
    ref="container"
    :class="[
      'relative isolate z-0 w-full overflow-hidden rounded-[14px] border border-[var(--hairline)]',
      props.heightClass,
    ]"
  />
</template>
