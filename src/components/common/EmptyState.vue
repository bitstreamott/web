<script setup lang="ts">
import type { Component } from 'vue'

defineProps<{ title: string; description?: string; icon?: Component }>()
</script>

<template>
  <div class="flex flex-col items-center justify-center gap-3 rounded-xl border border-dashed px-6 py-12 text-center">
    <div v-if="icon" class="grid size-11 place-items-center rounded-full bg-accent text-accent-foreground">
      <component :is="icon" class="size-5" aria-hidden="true" />
    </div>
    <div class="max-w-sm space-y-1">
      <p class="text-sm font-medium text-foreground">{{ title }}</p>
      <p v-if="description" class="text-sm text-muted-foreground">{{ description }}</p>
    </div>
    <div v-if="$slots.default" class="mt-1 flex flex-wrap justify-center gap-2">
      <slot />
    </div>
  </div>
</template>
