<script setup lang="ts">
import { Skeleton } from '@/components/ui/skeleton'
import LoadingRegion from './LoadingRegion.vue'

/** World map card body: the map box plus the top countries list beside it, as on the dashboard. */
withDefaults(defineProps<{ height?: number; list?: boolean; bare?: boolean }>(), { height: 240, list: true })
</script>

<template>
  <LoadingRegion :bare="bare" :class="['grid items-center gap-4', list && 'md:grid-cols-[1fr_200px]']">
    <Skeleton :class="['w-full rounded-lg', list && 'hidden sm:block']" :style="{ height: `${height}px` }" />
    <div v-if="list" class="flex flex-col gap-1">
      <div v-for="i in 8" :key="i" class="flex min-h-10 items-center gap-2 px-2">
        <Skeleton class="size-4 rounded-sm" /><Skeleton class="h-4 flex-1" /><Skeleton class="h-4 w-10" />
      </div>
    </div>
  </LoadingRegion>
</template>
