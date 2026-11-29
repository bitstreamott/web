<script setup lang="ts">
import { Skeleton } from '@/components/ui/skeleton'
import LoadingRegion from './LoadingRegion.vue'

/**
 * Stacked list items. `dense` is one short line per row, for dropdown options and pickers.
 * `check` makes dense rows checkbox rows (box + label, 40px tall), for option lists in forms.
 * `avatar` adds a round icon slot on the left of full rows.
 */
withDefaults(defineProps<{ rows?: number; dense?: boolean; check?: boolean; avatar?: boolean; bare?: boolean }>(), { rows: 4 })
const widths = ['w-2/3', 'w-1/2', 'w-3/4', 'w-2/5', 'w-3/5']
</script>

<template>
  <LoadingRegion v-if="dense || check" :bare="bare">
    <div v-for="i in rows" :key="i" :class="['flex items-center gap-2 px-2', check ? 'min-h-10' : 'h-8']">
      <Skeleton v-if="check" class="size-4 shrink-0 rounded-[4px]" />
      <Skeleton :class="['h-3.5', widths[i % widths.length]]" />
    </div>
  </LoadingRegion>
  <LoadingRegion v-else :bare="bare" as="ul" class="flex flex-col divide-y">
    <li v-for="i in rows" :key="i" class="flex min-h-14 items-center gap-3 py-3">
      <Skeleton v-if="avatar" class="size-8 shrink-0 rounded-full" />
      <div class="min-w-0 flex-1">
        <Skeleton :class="['h-4', widths[i % widths.length]]" />
        <Skeleton class="mt-2 h-3 w-1/3" />
      </div>
    </li>
  </LoadingRegion>
</template>
