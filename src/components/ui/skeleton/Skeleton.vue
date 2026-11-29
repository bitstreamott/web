<script setup lang="ts">
import type { HTMLAttributes } from 'vue'
import { cn } from 'cn'

interface SkeletonProps {
  class?: HTMLAttributes['class']
}

const props = defineProps<SkeletonProps>()
</script>

<template>
  <!-- Decorative: the surrounding region carries aria-busy and one "Loading" label (see common/skeletons). -->
  <div
    data-slot="skeleton"
    aria-hidden="true"
    :class="cn('bs-skeleton rounded-md', props.class)"
  />
</template>
