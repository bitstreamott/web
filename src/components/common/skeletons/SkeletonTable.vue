<script setup lang="ts">
import { Skeleton } from '@/components/ui/skeleton'
import LoadingRegion from './LoadingRegion.vue'

/** DataTable before its first page arrives: toolbar, table (cards on phones), pagination. */
withDefaults(defineProps<{ rows?: number; cols?: number; toolbar?: boolean; bare?: boolean }>(), { rows: 8, cols: 5, toolbar: true })
// Fixed widths: reads as text and stays the same on every render.
const widths = ['w-3/4', 'w-1/2', 'w-2/3', 'w-2/5', 'w-1/3', 'w-3/5']
const w = (i: number) => widths[i % widths.length]
</script>

<template>
  <LoadingRegion :bare="bare" class="flex flex-col gap-3">
    <div v-if="toolbar" class="flex items-center gap-2">
      <Skeleton class="h-10 w-full rounded-lg sm:w-72 md:h-8" />
      <div class="flex-1" />
      <Skeleton class="hidden h-8 w-24 rounded-lg md:block" />
    </div>
    <div class="hidden overflow-hidden rounded-xl border bg-card md:block">
      <div class="flex h-10 items-center gap-6 border-b px-3">
        <Skeleton v-for="c in cols" :key="c" :class="['h-3 flex-1', c === 1 ? 'max-w-32' : 'max-w-20']" />
      </div>
      <div v-for="r in rows" :key="r" class="flex h-12 items-center gap-6 border-b px-3 last:border-0">
        <div v-for="c in cols" :key="c" class="flex-1"><Skeleton :class="['h-4', w(r + c)]" /></div>
      </div>
    </div>
    <ul class="flex flex-col gap-2 md:hidden">
      <li v-for="r in Math.min(rows, 4)" :key="r" class="rounded-xl border bg-card p-4">
        <Skeleton :class="['h-5', w(r)]" />
        <div class="mt-3 grid grid-cols-2 gap-x-4 gap-y-2">
          <div v-for="m in 2" :key="m"><Skeleton class="h-3 w-12" /><Skeleton :class="['mt-1.5 h-4', w(r + m)]" /></div>
        </div>
      </li>
    </ul>
    <div class="flex items-center justify-between gap-3">
      <Skeleton class="h-4 w-32" />
      <Skeleton class="h-8 w-44 rounded-lg" />
    </div>
  </LoadingRegion>
</template>
