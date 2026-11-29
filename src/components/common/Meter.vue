<script setup lang="ts">
import { computed } from 'vue'

/** Horizontal usage bar with thresholds (CPU, RAM, disk). Value 0..1. */
const props = withDefaults(defineProps<{ value: number; label: string; warn?: number; danger?: number }>(), {
  warn: 0.7,
  danger: 0.9,
})
const pct = computed(() => Math.round(Math.min(1, Math.max(0, props.value)) * 100))
const tone = computed(() =>
  props.value >= props.danger ? 'bg-destructive' : props.value >= props.warn ? 'bg-warning' : 'bg-primary',
)
</script>

<template>
  <div class="flex items-center gap-2">
    <div
      class="h-1.5 w-16 overflow-hidden rounded-full bg-muted"
      role="meter"
      :aria-label="label"
      aria-valuemin="0"
      aria-valuemax="100"
      :aria-valuenow="pct"
    >
      <div :class="['h-full rounded-full transition-[width]', tone]" :style="{ width: `${pct}%` }" />
    </div>
    <span class="w-9 text-right font-mono text-xs tabular text-muted-foreground">{{ pct }}%</span>
  </div>
</template>
