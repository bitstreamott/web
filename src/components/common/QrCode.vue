<script setup lang="ts">
import QRCode from 'qrcode'
import { ref, watchEffect } from 'vue'
import { Skeleton } from '@/components/ui/skeleton'

/**
 * QR code image: dark modules on a white tile with a quiet zone, so phones scan it in both themes.
 * Default 220px. Keep it at 200px or more so phone cameras read it easily.
 */
const props = withDefaults(defineProps<{ value: string; label: string; size?: number }>(), { size: 220 })
const src = ref('')

watchEffect(() => {
  const { value, size } = props
  if (!value) {
    src.value = ''
    return
  }
  QRCode.toDataURL(value, { margin: 2, width: size * 2, errorCorrectionLevel: 'M', color: { dark: '#10241c', light: '#ffffff' } })
    .then((url) => (src.value = url))
    .catch(() => (src.value = ''))
})
</script>

<template>
  <img
    v-if="src"
    :src="src"
    :alt="label"
    :width="size"
    :height="size"
    class="rounded-xl bg-white ring-1 ring-border"
  />
  <Skeleton v-else class="rounded-xl" :style="{ width: `${size}px`, height: `${size}px` }" />
</template>
