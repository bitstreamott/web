<script setup lang="ts">
import { Skeleton } from '@/components/ui/skeleton'
import LoadingRegion from './LoadingRegion.vue'
import SkeletonPageHeader from './SkeletonPageHeader.vue'
import SkeletonStats from './SkeletonStats.vue'
import SkeletonTable from './SkeletonTable.vue'

/** Detail page: header, tab strip, a row of tiles and the first tab's content. */
withDefaults(defineProps<{ tabs?: number; stats?: number; bare?: boolean }>(), { tabs: 4, stats: 4 })
</script>

<template>
  <LoadingRegion :bare="bare">
    <SkeletonPageHeader bare :actions="2" />
    <div v-if="tabs" class="mb-5 flex h-9 w-fit max-w-full gap-1 overflow-hidden rounded-lg bg-muted/60 p-1">
      <Skeleton v-for="i in tabs" :key="i" class="h-full w-20 rounded-md" />
    </div>
    <SkeletonStats v-if="stats" bare :count="stats" class="mb-6" />
    <SkeletonTable bare :rows="5" :toolbar="false" />
  </LoadingRegion>
</template>
