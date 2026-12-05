<script setup lang="ts">
// The owner's logo (login and menu): the uploaded logo, else their mark and
// name. With the Bitstream name it is the Bitstream logo, as before branding.
import { useBranding } from '@/composables/useBranding'
import BrandLogo from './BrandLogo.vue'
import ServiceMark from './ServiceMark.vue'

withDefaults(defineProps<{ size?: 'sm' | 'md' | 'lg' }>(), { size: 'md' })
const { name, isDefault, logo } = useBranding()
</script>

<template>
  <img
    v-if="logo"
    :src="logo"
    :alt="name"
    :class="['w-auto max-w-[220px] object-contain object-left', size === 'lg' ? 'h-12' : size === 'sm' ? 'h-8' : 'h-10']"
  />
  <BrandLogo v-else-if="isDefault" :size="size" />
  <span v-else class="inline-flex min-w-0 items-center gap-2.5" role="img" :aria-label="name">
    <ServiceMark :class="size === 'lg' ? 'size-10' : size === 'sm' ? 'size-7' : 'size-8'" />
    <span
      aria-hidden="true"
      :class="[
        'truncate font-semibold tracking-[-0.02em] text-foreground',
        size === 'lg' ? 'text-2xl' : size === 'sm' ? 'text-base' : 'text-lg',
      ]"
      >{{ name }}</span
    >
  </span>
</template>
