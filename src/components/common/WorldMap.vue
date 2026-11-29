<script setup lang="ts">
import '@/lib/echarts'
import type { EChartsOption } from 'echarts'
import { MapChart } from 'echarts/charts'
import { VisualMapComponent } from 'echarts/components'
import { registerMap, use } from 'echarts/core'
import { computed, onMounted, ref } from 'vue'
import VChart from 'vue-echarts'
import { useChartTheme } from '@/composables/useChartTheme'
import { useFormat } from '@/composables/useFormat'
import { flagUrl } from '@/lib/format'
import { Skeleton } from '@/components/ui/skeleton'

export interface CountryValue {
  /** ISO 3166 alpha-2, as GeoLite returns it. */
  code: string
  value: number
}

/**
 * Choropleth of the world. Country shapes ship with the app (src/assets/geo/world.json,
 * loaded on first use). The map is decorative backup: always render the same data as a
 * list next to it for screen readers and phones.
 */
use([MapChart, VisualMapComponent])

const props = withDefaults(defineProps<{ data: CountryValue[]; label: string; height?: number }>(), { height: 300 })
const emit = defineEmits<{ select: [code: string] }>()

const theme = useChartTheme()
const fmt = useFormat()
const ready = ref(false)

let registered = false
onMounted(async () => {
  if (!registered) {
    const geo = await import('@/assets/geo/world.json')
    registerMap('world', geo.default as unknown as Parameters<typeof registerMap>[1])
    registered = true
  }
  ready.value = true
})

const option = computed<EChartsOption>(() => {
  const c = theme.value
  const max = Math.max(1, ...props.data.map((d) => d.value))
  return {
    tooltip: {
      trigger: 'item',
      backgroundColor: c.card,
      borderColor: c.border,
      textStyle: { color: c.fg, fontSize: 12 },
      formatter: (p) => {
        const item = p as { name: string; value?: number }
        // Codes come from our own data; checked anyway since this string is HTML.
        const img = /^[A-Z]{2}$/.test(item.name)
          ? `<img src="${flagUrl(item.name)}" alt="" width="14" height="14" style="display:inline-block;vertical-align:-2px;border-radius:50%;margin-right:4px" />`
          : ''
        return `${img}${fmt.country(item.name)}<br/><b>${fmt.number(Number(item.value) || 0)}</b>`
      },
    },
    visualMap: {
      show: false,
      min: 0,
      max,
      inRange: { color: [c.primarySoft, c.primary] },
    },
    series: [
      {
        type: 'map',
        map: 'world',
        roam: false,
        left: 0,
        right: 0,
        top: 8,
        bottom: 8,
        aspectScale: 0.85,
        itemStyle: { areaColor: c.empty, borderColor: c.card, borderWidth: 0.6 },
        emphasis: { label: { show: false }, itemStyle: { areaColor: c.series[1] } },
        select: { disabled: true },
        data: props.data.map((d) => ({ name: d.code.toUpperCase(), value: d.value })),
      },
    ],
  }
})

function onClick(p: { name?: string }) {
  if (p.name) emit('select', p.name)
}
</script>

<template>
  <figure :aria-label="label" :style="{ height: `${height}px` }">
    <VChart v-if="ready" :option="option" autoresize class="size-full" aria-hidden="true" @click="onClick" />
    <Skeleton v-else class="size-full rounded-lg" />
  </figure>
</template>
