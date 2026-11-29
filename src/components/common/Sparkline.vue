<script setup lang="ts">
import { computed } from 'vue'

/** Tiny decorative trend line in plain SVG. The number next to it carries the meaning. */
const props = withDefaults(
  defineProps<{
    data: number[]
    tone?: 'primary' | 'destructive' | 'muted'
    /** Fill the parent width (machine tiles) instead of the fixed 96px. */
    fluid?: boolean
    /** Fixed top of the scale (100 for percents), so small wiggles stay small. The bottom is then 0. */
    max?: number
  }>(),
  { tone: 'primary', fluid: false, max: undefined },
)
const W = 96
const H = 28
const points = computed(() => {
  const d = props.data
  if (d.length < 2) return ''
  const min = props.max === undefined ? Math.min(...d) : 0
  const span = (props.max === undefined ? Math.max(...d) : Math.max(props.max, ...d)) - min || 1
  return d
    .map((v, i) => `${((i / (d.length - 1)) * W).toFixed(1)},${(H - 2 - ((v - min) / span) * (H - 4)).toFixed(1)}`)
    .join(' ')
})
const fill = computed(() =>
  props.tone === 'destructive' ? 'fill-destructive/10' : props.tone === 'muted' ? 'fill-muted' : 'fill-primary/10',
)
const stroke = computed(() =>
  props.tone === 'destructive'
    ? 'stroke-destructive'
    : props.tone === 'muted'
      ? 'stroke-muted-foreground'
      : 'stroke-primary',
)
</script>

<template>
  <svg
    :viewBox="`0 0 ${W} ${H}`"
    :class="['overflow-visible', fluid ? 'h-6 w-full' : 'h-7 w-24']"
    preserveAspectRatio="none"
    aria-hidden="true"
  >
    <template v-if="points">
      <polygon :points="`0,${H} ${points} ${W},${H}`" :class="fill" />
      <polyline
        :points="points"
        fill="none"
        stroke-width="1.5"
        stroke-linejoin="round"
        stroke-linecap="round"
        vector-effect="non-scaling-stroke"
        :class="stroke"
      />
    </template>
  </svg>
</template>
