<script setup lang="ts">
import { CircleCheck, LoaderCircle, TriangleAlert } from '@lucide/vue'
import { useI18n } from 'vue-i18n'
import { RouterLink } from 'vue-router'
import type { ProbeResult } from '@/api/types'
import { useFormat } from '@/composables/useFormat'

/** ffprobe result: codecs, resolution, bitrate, time to open. */
defineProps<{ result?: ProbeResult | null; loading?: boolean; error?: string }>()
const { t } = useI18n()
const fmt = useFormat()
</script>

<template>
  <div aria-live="polite" class="rounded-lg border bg-muted/40 p-3 text-sm">
    <p v-if="loading" class="flex items-center gap-2 text-muted-foreground">
      <LoaderCircle class="size-4 shrink-0 animate-spin" aria-hidden="true" />{{ t('content.sources.testing') }}
    </p>
    <p v-else-if="error" class="text-destructive">{{ error }}</p>
    <template v-else-if="result">
      <div v-if="!result.ok" class="space-y-1">
        <!-- The server's error text is English and technical: the translated reason first, the node's words below it. -->
        <p class="text-destructive">{{ t(`content.probe.errors.${result.error_code ?? 'probe_failed'}`) }}</p>
        <RouterLink v-if="result.error_code === 'no_node_online'" to="/nodes" class="font-medium text-primary underline-offset-4 hover:underline">
          {{ t('content.probe.goToServers') }}
        </RouterLink>
        <p v-else-if="result.error && result.error_code !== 'node_offline'" class="font-mono text-xs break-all text-muted-foreground">
          <span class="sr-only">{{ t('content.probe.details') }}: </span>{{ result.error }}
        </p>
        <p v-if="result.node_name" class="text-xs text-muted-foreground">{{ t('content.probe.testedOn') }}: {{ result.node_name }}</p>
      </div>
      <p v-if="result.ok && result.llod_compatible !== undefined" class="mb-2.5">
        <span
          :class="[
            'inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium ring-1 ring-inset',
            result.llod_compatible ? 'bg-success/12 text-success ring-success/25' : 'bg-muted text-muted-foreground ring-border',
          ]"
        >
          <component :is="result.llod_compatible ? CircleCheck : TriangleAlert" class="size-3.5" aria-hidden="true" />
          {{ result.llod_compatible ? t('content.probe.llodYes') : t('content.probe.llodNo') }}
        </span>
      </p>
      <dl v-if="result.ok" class="grid grid-cols-2 gap-x-4 gap-y-1.5 sm:grid-cols-4">
        <div>
          <dt class="text-xs text-muted-foreground">{{ t('content.probe.video') }}</dt>
          <dd class="font-medium">{{ result.video?.[0] ? `${result.video[0].codec ?? ''} ${result.video[0].profile ?? ''}` : t('content.na') }}</dd>
        </div>
        <div>
          <dt class="text-xs text-muted-foreground">{{ t('content.probe.resolution') }}</dt>
          <dd class="font-medium tabular">
            <template v-if="result.video?.[0]?.width">{{ result.video[0].width }}x{{ result.video[0].height }}<template v-if="result.video[0].fps"> @ {{ fmt.number(result.video[0].fps, { maximumFractionDigits: 2 }) }}</template></template>
            <template v-else>{{ t('content.na') }}</template>
          </dd>
        </div>
        <div>
          <dt class="text-xs text-muted-foreground">{{ t('content.probe.audio') }}</dt>
          <dd class="font-medium">{{ result.audio?.map((a) => (a.language ? `${a.codec ?? ''} (${a.language})` : (a.codec ?? ''))).join(', ') || t('content.na') }}</dd>
        </div>
        <div>
          <dt class="text-xs text-muted-foreground">{{ t('content.fields.bitrate') }}</dt>
          <dd class="font-medium tabular">{{ result.bitrate_kbps ? fmt.bitrate(result.bitrate_kbps * 1000) : t('content.notReported') }}</dd>
        </div>
        <div>
          <dt class="text-xs text-muted-foreground">{{ t('content.probe.openTime') }}</dt>
          <dd class="font-medium tabular">{{ result.duration_ms_to_open != null ? t('content.probe.ms', { ms: fmt.number(result.duration_ms_to_open) }) : t('content.na') }}</dd>
        </div>
        <div>
          <dt class="text-xs text-muted-foreground">{{ t('content.probe.format') }}</dt>
          <dd class="font-medium">{{ result.format || t('content.na') }}</dd>
        </div>
        <div v-if="result.node_name">
          <dt class="text-xs text-muted-foreground">{{ t('content.probe.testedOn') }}</dt>
          <dd class="font-medium break-words">{{ result.node_name }}</dd>
        </div>
        <div v-if="result.subtitles?.length">
          <dt class="text-xs text-muted-foreground">{{ t('content.probe.subtitles') }}</dt>
          <dd class="font-medium">{{ result.subtitles.map((s) => s.language || s.codec).join(', ') }}</dd>
        </div>
      </dl>
    </template>
  </div>
</template>
