<script setup lang="ts">
// Inline copy of src/assets/logo-mark.svg so it follows the theme tokens.
defineProps<{ class?: string }>()
</script>

<template>
  <svg :class="['size-8 shrink-0', $props.class]" viewBox="0 0 32 32" fill="none" aria-hidden="true">
    <rect width="32" height="32" rx="8" class="fill-primary" />
    <path d="M11 8v16" class="stroke-primary-foreground" stroke-width="3.5" stroke-linecap="round" />
    <circle cx="16.5" cy="18.5" r="5.5" class="stroke-primary-foreground" stroke-width="3.5" />
    <circle cx="23.25" cy="9.25" r="2.5" class="fill-[#9FE0AE] dark:fill-[#1E5A43]" />
  </svg>
</template>
