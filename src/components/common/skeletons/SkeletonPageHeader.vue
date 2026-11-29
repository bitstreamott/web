<script setup lang="ts">
import { Skeleton } from '@/components/ui/skeleton'
import LoadingRegion from './LoadingRegion.vue'

/** Same box as PageHeader: title, one line of description, actions on the right. */
withDefaults(defineProps<{ description?: boolean; actions?: number; bare?: boolean }>(), { description: true, actions: 1 })
</script>

<template>
  <LoadingRegion :bare="bare" class="flex flex-col gap-3 pb-6 sm:flex-row sm:items-end sm:justify-between">
    <div class="min-w-0 flex-1">
      <Skeleton class="h-8 w-48 max-w-full" />
      <Skeleton v-if="description" class="mt-1 h-5 w-80 max-w-full" />
    </div>
    <div v-if="actions" class="flex shrink-0 gap-2">
      <Skeleton v-for="i in actions" :key="i" class="h-10 w-28 rounded-lg md:h-8" />
    </div>
  </LoadingRegion>
</template>
