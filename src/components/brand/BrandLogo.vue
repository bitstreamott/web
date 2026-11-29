<script setup lang="ts">
import BrandMark from './BrandMark.vue'

withDefaults(defineProps<{ size?: 'sm' | 'md' | 'lg' }>(), { size: 'md' })
</script>

<template>
  <span class="inline-flex items-center gap-2.5" role="img" aria-label="Bitstream">
    <BrandMark :class="size === 'lg' ? 'size-10' : size === 'sm' ? 'size-7' : 'size-8'" />
    <span
      aria-hidden="true"
      :class="[
        'font-semibold tracking-[-0.02em] text-foreground',
        size === 'lg' ? 'text-2xl' : size === 'sm' ? 'text-base' : 'text-lg',
      ]"
      >Bitstream</span
    >
  </span>
</template>
