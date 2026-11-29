<script setup lang="ts">
import { CircleCheck } from '@lucide/vue'

/** Step pills for a create wizard (same look as the M3U import). Done steps are buttons that go back. */
defineProps<{ steps: string[]; current: number; label: string; locked?: boolean }>()
const emit = defineEmits<{ go: [index: number] }>()
</script>

<template>
  <ol class="mb-6 flex flex-wrap gap-2 text-sm" :aria-label="label">
    <li v-for="(s, i) in steps" :key="s" :aria-current="i === current ? 'step' : undefined">
      <component
        :is="i < current && !locked ? 'button' : 'span'"
        :type="i < current && !locked ? 'button' : undefined"
        :class="[
          'inline-flex min-h-8 items-center gap-2 rounded-full border px-3 py-1',
          i === current ? 'border-primary bg-accent font-medium' : i < current ? 'text-foreground' : 'text-muted-foreground',
          i < current && !locked ? 'hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none' : '',
        ]"
        @click="i < current && !locked && emit('go', i)"
      >
        <CircleCheck v-if="i < current" class="size-4 text-success" aria-hidden="true" />
        <span v-else class="tabular">{{ i + 1 }}</span>
        {{ s }}
      </component>
    </li>
  </ol>
</template>
