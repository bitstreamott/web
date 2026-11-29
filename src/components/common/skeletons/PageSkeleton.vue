<script setup lang="ts">
import { Card, CardContent, CardHeader } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'
import LoadingRegion from './LoadingRegion.vue'
import SkeletonCardGrid from './SkeletonCardGrid.vue'
import SkeletonChart from './SkeletonChart.vue'
import SkeletonDetail from './SkeletonDetail.vue'
import SkeletonForm from './SkeletonForm.vue'
import SkeletonPageHeader from './SkeletonPageHeader.vue'
import SkeletonStats from './SkeletonStats.vue'
import SkeletonTable from './SkeletonTable.vue'

/** A whole page while its code (the route chunk) loads. Route meta `skeleton` picks the shape. */
withDefaults(defineProps<{ variant?: 'table' | 'grid' | 'form' | 'detail' | 'dashboard' }>(), { variant: 'table' })
</script>

<template>
  <LoadingRegion>
    <SkeletonDetail v-if="variant === 'detail'" bare />
    <template v-else>
      <SkeletonPageHeader bare :actions="variant === 'form' ? 0 : 1" />
      <SkeletonCardGrid v-if="variant === 'grid'" bare />
      <SkeletonForm v-else-if="variant === 'form'" bare :sections="2" />
      <template v-else-if="variant === 'dashboard'">
        <Skeleton class="mb-6 h-12 w-full rounded-xl" />
        <SkeletonStats bare :count="6" class="mb-6 xl:grid-cols-3 min-[112.5rem]:grid-cols-6" />
        <div class="grid gap-4 xl:grid-cols-2">
          <Card v-for="i in 2" :key="i">
            <CardHeader><Skeleton class="h-[22px] w-40" /><Skeleton class="h-5 w-28" /></CardHeader>
            <CardContent><SkeletonChart bare /></CardContent>
          </Card>
        </div>
      </template>
      <SkeletonTable v-else bare />
    </template>
  </LoadingRegion>
</template>
