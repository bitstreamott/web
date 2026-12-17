<script setup lang="ts">
import { Eye } from '@lucide/vue'
import { useI18n } from 'vue-i18n'

/** People watching a movie, series or episode now. Zero is shown dimmed. */
defineProps<{ n: number }>()
const { t } = useI18n()
</script>

<template>
  <span class="inline-flex items-center gap-1 tabular" :class="n ? 'font-medium text-primary' : 'text-muted-foreground'" :title="t('content.vod.watchingN', { n }, n)">
    <Eye class="size-3.5" aria-hidden="true" />{{ n }}<span class="sr-only">{{ t('content.vod.watchingN', { n }, n) }}</span>
  </span>
</template>
