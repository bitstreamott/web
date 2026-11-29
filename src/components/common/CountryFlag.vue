<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useFormat } from '@/composables/useFormat'
import { flagUrl } from '@/lib/format'

/**
 * Round SVG flag (public/flags, circle-flags, MIT). Emoji flags do not render on Windows,
 * so never use them. The country name is the tooltip and, unless `decorative` (the name is
 * already visible next to the flag), screen reader text.
 */
const props = defineProps<{ code: string | null | undefined; decorative?: boolean }>()
const fmt = useFormat()
const cc = computed(() => (/^[a-z]{2}$/i.test(props.code ?? '') ? props.code!.toUpperCase() : ''))
const broken = ref(false)
watch(cc, () => (broken.value = false))
</script>

<template>
  <span v-if="cc" class="inline-flex shrink-0 items-center" :title="fmt.country(cc)">
    <img :src="flagUrl(broken ? 'xx' : cc)" alt="" width="16" height="16" loading="lazy" decoding="async" class="size-4 rounded-full shadow-[0_0_0_1px_rgb(0_0_0/0.08)]" @error="broken = true" />
    <span v-if="!decorative" class="sr-only">{{ fmt.country(cc) }}</span>
  </span>
</template>
