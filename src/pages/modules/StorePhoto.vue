<script setup lang="ts">
import { Puzzle } from '@lucide/vue'
import { useQuery } from '@tanstack/vue-query'
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { storeApi } from '@/api/modules'

/** A store photo, loaded through this panel's server with the session (an <img src> cannot send it). */
const props = defineProps<{ id: number | null; alt: string }>()
const q = useQuery({
  queryKey: computed(() => ['modules', 'photo', props.id]),
  queryFn: () => storeApi.photo(props.id!),
  enabled: computed(() => props.id !== null),
  staleTime: Infinity,
  retry: false,
  meta: { silent: true },
})
const url = ref('')
const drop = () => url.value && URL.revokeObjectURL(url.value)
watch(
  () => q.data.value,
  (b) => {
    drop()
    url.value = b ? URL.createObjectURL(b) : ''
  },
  { immediate: true },
)
onBeforeUnmount(drop)
</script>

<template>
  <img v-if="url" :src="url" :alt="alt" class="bg-muted object-cover" />
  <div v-else class="grid place-items-center bg-muted text-muted-foreground">
    <Puzzle class="size-6" aria-hidden="true" />
  </div>
</template>
