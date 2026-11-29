<script setup lang="ts">
import { Skeleton } from '@/components/ui/skeleton'
import LoadingRegion from './LoadingRegion.vue'

/**
 * Grid of cards. "poster" keeps the 2:3 cover box and title of the movie grid, so the real
 * posters drop in without a jump. "card" is a bordered card with a title and two lines.
 * The default columns are the movie grid's; override them with `class`.
 */
withDefaults(defineProps<{ count?: number; variant?: 'poster' | 'card'; bare?: boolean }>(), { count: 10, variant: 'poster' })
</script>

<template>
  <LoadingRegion
    :bare="bare"
    as="ul"
    :class="['grid gap-4', variant === 'poster' ? 'grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 2xl:grid-cols-7' : 'sm:grid-cols-2 xl:grid-cols-3']"
  >
    <template v-if="variant === 'poster'">
      <li v-for="i in count" :key="i"><Skeleton class="aspect-[2/3] w-full rounded-lg" /><Skeleton class="mt-2 h-4 w-3/4" /></li>
    </template>
    <template v-else>
      <li v-for="i in count" :key="i" class="rounded-xl border bg-card p-4">
        <Skeleton class="h-5 w-1/2" /><Skeleton class="mt-4 h-4 w-3/4" /><Skeleton class="mt-2 h-4 w-2/3" />
      </li>
    </template>
  </LoadingRegion>
</template>
