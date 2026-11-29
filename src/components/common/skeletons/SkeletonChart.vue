<script setup lang="ts">
import { Skeleton } from '@/components/ui/skeleton'
import LoadingRegion from './LoadingRegion.vue'

/** Chart area of a given height: faint bars on a baseline, the size of the real chart. */
withDefaults(defineProps<{ height?: number; bare?: boolean }>(), { height: 240 })
const bars = [38, 52, 45, 60, 72, 58, 66, 80, 62, 70, 55, 48, 64, 76, 68, 84, 74, 60, 52, 66]
</script>

<template>
  <LoadingRegion :bare="bare" class="flex w-full items-end gap-1.5 border-b pb-px" :style="{ height: `${height}px` }">
    <Skeleton v-for="(h, i) in bars" :key="i" class="flex-1 rounded-b-none" :style="{ height: `${h}%` }" />
  </LoadingRegion>
</template>
