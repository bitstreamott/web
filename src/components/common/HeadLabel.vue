<script setup lang="ts">
import type { Column } from './data-table'

/** Header text of a table column, or its icon with the text as name and tooltip. */
defineProps<{ column: Column }>()
</script>

<template>
  <span v-if="column.icon" class="inline-flex align-middle" :title="column.label"><component :is="column.icon" class="size-4" aria-hidden="true" /><span class="sr-only">{{ column.label }}</span></span>
  <template v-else>{{ column.label }}</template>
</template>
