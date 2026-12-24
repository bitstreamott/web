<script setup lang="ts">
import { Lock } from '@lucide/vue'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { useFormat } from '@/composables/useFormat'
import type { Quality } from './form'

/** What the test found in a protected (DRM) DASH source, and that it will not play. */
const props = defineProps<{ list: Quality[] }>()
const { t } = useI18n()
const fmt = useFormat()
const sorted = computed(() => [...props.list].sort((a, b) => (b.bitrate_kbps ?? 0) - (a.bitrate_kbps ?? 0)))
</script>

<template>
  <div class="overflow-hidden rounded-lg border text-[13px]" aria-live="polite">
    <div class="space-y-2 px-3 py-2.5">
      <p class="font-medium">{{ t('content.dash.found', { n: list.length }) }}</p>
      <ul class="flex flex-wrap gap-1.5">
        <li v-for="q in sorted" :key="q.id" :title="[q.width ? `${q.width}x${q.height}` : '', q.codec].filter(Boolean).join(' · ')" class="flex min-h-8 items-center gap-1.5 rounded-md border px-2.5">
          {{ q.height ? `${q.height}p` : q.id }}
          <span v-if="q.bitrate_kbps" class="tabular text-xs text-muted-foreground">{{ fmt.bitrate(q.bitrate_kbps * 1000) }}</span>
        </li>
      </ul>
    </div>
    <p class="flex items-start gap-2 border-t bg-muted/40 px-3 py-2">
      <Lock class="mt-0.5 size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />{{ t('content.dash.protectedNote') }}
    </p>
  </div>
</template>
