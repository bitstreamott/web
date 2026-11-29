<script setup lang="ts">
import { Skeleton } from '@/components/ui/skeleton'
import LoadingRegion from './LoadingRegion.vue'

/** Row of StatCard tiles (label, value, hint). Override the grid columns with `class`. */
withDefaults(defineProps<{ count?: number; bare?: boolean }>(), { count: 4 })
</script>

<template>
  <LoadingRegion :bare="bare" class="grid grid-cols-2 gap-3 xl:grid-cols-4">
    <div v-for="i in count" :key="i" class="flex flex-col gap-3 rounded-xl border bg-card p-4">
      <div class="flex h-5 items-center justify-between"><Skeleton class="h-3.5 w-24" /><Skeleton class="size-4 rounded" /></div>
      <Skeleton class="h-[26px] w-20" />
      <Skeleton class="h-4 w-28 max-w-full" />
    </div>
  </LoadingRegion>
</template>
