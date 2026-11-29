<script setup lang="ts">
import '@/lib/echarts'
import type { EChartsOption } from 'echarts'
import { computed } from 'vue'
import VChart from 'vue-echarts'
import { useChartTheme } from '@/composables/useChartTheme'
import { useFormat } from '@/composables/useFormat'

export interface MetricSeries {
  name: string
  /** [unix ms, value] */
  data: [number, number][]
}

/**
 * Time series chart (line, area or bar) in brand colors, locale-aware axes and tooltips.
 * Always pass `summary`: screen readers get it instead of the canvas.
 */
const props = withDefaults(
  defineProps<{
    series: MetricSeries[]
    kind?: 'line' | 'area' | 'bar'
    stacked?: boolean
    unit?: 'number' | 'bytes' | 'bitrate' | 'percent'
    height?: number
    label: string
    summary: string
  }>(),
  { kind: 'area', unit: 'number', height: 260 },
)

const theme = useChartTheme()
const fmt = useFormat()

function value(v: number) {
  switch (props.unit) {
    case 'bytes':
      return fmt.bytes(v)
    case 'bitrate':
      return fmt.bitrate(v)
    case 'percent':
      return fmt.percent(v, 0)
    default:
      return fmt.compact(v)
  }
}

const option = computed<EChartsOption>(() => {
  const c = theme.value
  const spanMs = (() => {
    const d = props.series[0]?.data
    return d && d.length > 1 ? (d.at(-1)?.[0] ?? 0) - (d[0]?.[0] ?? 0) : 0
  })()
  const axisTime = (ms: number) =>
    spanMs > 2 * 86400_000 ? fmt.date(ms, { day: 'numeric', month: 'short' }) : fmt.date(ms, { hour: '2-digit', minute: '2-digit' })

  return {
    color: c.series,
    textStyle: { fontFamily: c.font, color: c.muted },
    animationDuration: 400,
    grid: { left: 4, right: 8, top: props.series.length > 1 ? 36 : 12, bottom: 4, containLabel: true },
    legend:
      props.series.length > 1
        ? { type: 'scroll', top: 0, left: 0, right: 0, icon: 'roundRect', itemWidth: 10, itemHeight: 10, textStyle: { color: c.muted, fontSize: 12 }, pageIconColor: c.fg, pageIconInactiveColor: c.border, pageIconSize: 10, pageTextStyle: { color: c.muted } }
        : undefined,
    tooltip: {
      trigger: 'axis',
      backgroundColor: c.card,
      borderColor: c.border,
      textStyle: { color: c.fg, fontSize: 12 },
      axisPointer: { type: props.kind === 'bar' ? 'shadow' : 'line', lineStyle: { color: c.border } },
      valueFormatter: (v) => value(Number(v)),
    },
    xAxis: {
      type: 'time',
      axisLine: { lineStyle: { color: c.border } },
      axisTick: { show: false },
      splitLine: { show: false },
      axisLabel: { color: c.muted, fontSize: 11, hideOverlap: true, formatter: (v: number) => axisTime(v) },
    },
    yAxis: {
      type: 'value',
      splitNumber: 4,
      axisLabel: { color: c.muted, fontSize: 11, formatter: (v: number) => value(v) },
      splitLine: { lineStyle: { color: c.border, type: [4, 4] } },
    },
    series: props.series.map((s) => ({
      name: s.name,
      type: props.kind === 'bar' ? 'bar' : 'line',
      data: s.data,
      stack: props.stacked ? 'total' : undefined,
      smooth: 0.25,
      showSymbol: false,
      symbol: 'circle',
      lineStyle: { width: 1.75 },
      barMaxWidth: 18,
      itemStyle: props.kind === 'bar' ? { borderRadius: [3, 3, 0, 0] } : undefined,
      areaStyle: props.kind === 'area' ? { opacity: props.stacked ? 0.22 : 0.12 } : undefined,
      emphasis: { focus: 'series' },
    })),
  }
})
</script>

<template>
  <figure :aria-label="label">
    <VChart :option="option" autoresize :style="{ height: `${height}px` }" aria-hidden="true" />
    <figcaption class="sr-only">{{ summary }}</figcaption>
  </figure>
</template>
