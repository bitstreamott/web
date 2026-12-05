<script setup lang="ts">
import { useElementSize, useMediaQuery } from '@vueuse/core'
import { computed, useTemplateRef, watchEffect } from 'vue'
import { Skeleton } from '@/components/ui/skeleton'

/** Title + one primary action on the right (slot "actions"), secondary actions go in a menu. */
const props = defineProps<{
  title: string
  description?: string
  /** Title not known yet (detail page loading). */
  loading?: boolean
  /**
   * Desktop: pin the header under the topbar so only the content below scrolls.
   * Its height is published as --page-head on <html> for side menus that stick below it.
   */
  pinned?: boolean
}>()

const wide = useMediaQuery('(min-width: 768px)')
const el = useTemplateRef<HTMLElement>('el')
const { height } = useElementSize(el, undefined, { box: 'border-box' })
const px = computed(() => (props.pinned && wide.value ? Math.round(height.value) : 0))
watchEffect((onCleanup) => {
  if (!props.pinned) return
  document.documentElement.style.setProperty('--page-head', `${px.value}px`)
  onCleanup(() => document.documentElement.style.removeProperty('--page-head'))
})
</script>

<template>
  <div
    ref="el"
    :class="
      pinned &&
      '-mx-4 bg-background/90 px-4 backdrop-blur-md supports-[backdrop-filter]:bg-background/75 md:sticky md:top-(--sticky-top,3.5rem) md:z-20 md:-mx-6 md:-mt-6 md:px-6 md:pt-6 lg:-mx-8 lg:px-8'
    "
  >
    <header :class="['flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between', pinned ? 'pb-4' : 'pb-6']">
      <div class="min-w-0">
        <Skeleton v-if="loading" class="h-8 w-48 max-w-full" />
        <h1 v-else class="text-[28px] leading-tight font-bold tracking-[-0.025em] text-foreground md:text-[32px]">{{ title }}</h1>
        <p v-if="description" class="mt-1 text-sm text-muted-foreground">{{ description }}</p>
        <slot name="meta" />
      </div>
      <div v-if="$slots.actions" class="flex shrink-0 flex-wrap items-center gap-2">
        <slot name="actions" />
      </div>
    </header>
  </div>
</template>
