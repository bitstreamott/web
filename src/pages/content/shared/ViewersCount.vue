<script setup lang="ts">
import { Eye } from '@lucide/vue'
import { useI18n } from 'vue-i18n'
import { showWatchers, type WatchTarget } from '@/composables/useWatchers'

/** Live viewers or connections: a green pill with the count, zero dimmed; with a target, a click shows who. */
defineProps<{ n: number; target?: WatchTarget; label?: string }>()
const { t } = useI18n()
</script>

<template>
  <component
    :is="target && n ? 'button' : 'span'"
    :type="target && n ? 'button' : undefined"
    class="inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-xs tabular-nums"
    :class="[n ? 'border-success/25 bg-success/12 font-semibold text-success' : 'border-transparent text-muted-foreground', target && n && 'cursor-pointer hover:bg-success/20']"
    :title="label ?? t('content.vod.watchingN', { n }, n)"
    @click="target && n && showWatchers(target)"
  >
    <Eye class="size-3.5" aria-hidden="true" />{{ n }}<span class="sr-only">{{ label ?? t('content.vod.watchingN', { n }, n) }}</span>
  </component>
</template>
