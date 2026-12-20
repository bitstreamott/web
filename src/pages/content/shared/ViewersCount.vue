<script setup lang="ts">
import { Eye } from '@lucide/vue'
import { useI18n } from 'vue-i18n'
import { showWatchers, type WatchTarget } from '@/composables/useWatchers'

/** People watching a movie, series or episode now. Zero is shown dimmed; with a target, a click shows who. */
defineProps<{ n: number; target?: WatchTarget }>()
const { t } = useI18n()
</script>

<template>
  <component
    :is="target && n ? 'button' : 'span'"
    :type="target && n ? 'button' : undefined"
    class="inline-flex items-center gap-1 tabular"
    :class="[n ? 'font-medium text-primary' : 'text-muted-foreground', target && n && 'cursor-pointer rounded hover:underline']"
    :title="t('content.vod.watchingN', { n }, n)"
    @click="target && n && showWatchers(target)"
  >
    <Eye class="size-3.5" aria-hidden="true" />{{ n }}<span class="sr-only">{{ t('content.vod.watchingN', { n }, n) }}</span>
  </component>
</template>
