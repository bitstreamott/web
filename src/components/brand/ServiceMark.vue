<script setup lang="ts">
// The owner's square symbol (collapsed menu): the uploaded mark, else the
// first letter of the service name, else the Bitstream mark.
import { computed } from 'vue'
import { useBranding } from '@/composables/useBranding'
import BrandMark from './BrandMark.vue'

defineProps<{ class?: string }>()
const { name, isDefault, mark } = useBranding()
const initial = computed(() => [...name.value.trim()][0]?.toUpperCase() ?? '')
</script>

<template>
  <img v-if="mark" :src="mark" alt="" :class="['size-8 shrink-0 rounded-lg object-contain', $props.class]" />
  <BrandMark v-else-if="isDefault" :class="$props.class" />
  <span
    v-else
    aria-hidden="true"
    :class="['grid size-8 shrink-0 place-items-center rounded-lg bg-primary font-semibold text-primary-foreground', $props.class]"
    >{{ initial }}</span
  >
</template>
