<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { RouterLink } from 'vue-router'
import CountryFlag from '@/components/common/CountryFlag.vue'
import { Badge } from '@/components/ui/badge'
import { useFormat } from '@/composables/useFormat'
import { useHideIps } from '@/composables/useHideIps'
import { maskIp } from '@/lib/ops'
import type { Format } from './views'

/** One table cell of a Logs view, rendered by column format. */
const props = defineProps<{ format: Format; value: unknown; row: Record<string, unknown> }>()
const { t } = useI18n()
const fmt = useFormat()
const hideIps = useHideIps()

type Ref = { id?: number; username?: string; role?: string } | null
const ref = computed(() => props.value as Ref)
const evidence = computed(() => (Array.isArray(props.value) ? (props.value as { code: string; points: number }[]) : []))
const level = computed(() => (typeof props.value === 'string' ? props.value : ''))
const levelVariant = computed(() => (level.value === 'error' ? 'destructive' : level.value === 'warn' ? 'outline' : 'secondary'))
const score = computed(() => Number(props.value ?? 0))
const json = computed(() => {
  const v = props.value
  if (!v || (typeof v === 'object' && Object.keys(v).length === 0)) return ''
  return JSON.stringify(v)
})
</script>

<template>
  <span v-if="format === 'channel' && row.stream_id == null" class="font-medium">{{ t('logs.allChannels') }}</span>
  <template v-else-if="value === null || value === undefined || value === ''">
    <span class="text-muted-foreground">-</span>
  </template>
  <time v-else-if="format === 'time'" :datetime="String(value)" class="tabular whitespace-nowrap">{{ fmt.dateTime(String(value)) }}</time>
  <template v-else-if="format === 'line'">
    <RouterLink v-if="ref?.id" :to="`/lines/${ref.id}`" class="font-medium hover:underline">{{ ref.username || `#${ref.id}` }}</RouterLink>
  </template>
  <template v-else-if="format === 'user'">
    <RouterLink v-if="ref?.id" :to="`/users/${ref.id}`" class="hover:underline">{{ ref.username || `#${ref.id}` }}</RouterLink>
  </template>
  <span v-else-if="format === 'ip'" class="inline-flex items-center gap-1.5 font-mono text-[13px]">
    <CountryFlag v-if="row.country_code" :code="String(row.country_code)" />
    <span class="break-all">{{ hideIps ? maskIp(String(value)) : value }}</span>
  </span>
  <span v-else-if="format === 'bytes'" class="tabular">{{ fmt.bytes(Number(value)) }}</span>
  <span v-else-if="format === 'duration'" class="tabular">{{ fmt.duration(Number(value)) }}</span>
  <span v-else-if="format === 'ms'" class="tabular">{{ fmt.number(Math.round(Number(value))) }} ms</span>
  <span v-else-if="format === 'number'" class="tabular">{{ fmt.number(Number(value)) }}</span>
  <Badge v-else-if="format === 'level'" :variant="levelVariant">{{ t(`logs.level.${level}`) }}</Badge>
  <span v-else-if="format === 'bool'">{{ value ? t('logs.yes') : t('logs.no') }}</span>
  <span v-else-if="format === 'score'" class="inline-flex items-center gap-2">
    <span class="h-1.5 w-14 overflow-hidden rounded-full bg-muted" aria-hidden="true">
      <span class="block h-full" :class="score >= 80 ? 'bg-destructive' : score >= 60 ? 'bg-amber-500' : 'bg-primary'" :style="{ width: `${score}%` }" />
    </span>
    <span class="tabular font-medium">{{ score }}</span>
  </span>
  <Badge v-else-if="format === 'status'" variant="outline">{{ t(`logs.status.${value}`, String(value)) }}</Badge>
  <span v-else-if="format === 'evidence'" class="flex max-w-72 flex-wrap gap-1">
    <Badge v-for="e in evidence" :key="e.code" variant="secondary">{{ t(`logs.evidence.${e.code}`, e.code) }} +{{ e.points }}</Badge>
  </span>
  <code v-else-if="format === 'json'" class="block max-w-72 truncate text-xs text-muted-foreground" :title="json">{{ json }}</code>
  <span v-else-if="format === 'content'" class="block max-w-48 truncate">{{ value }}</span>
  <span v-else-if="format === 'endReason'">{{ t(`ops.history.endReasons.${value}`, String(value)) }}</span>
  <span v-else-if="format === 'mono'" class="font-mono text-[13px] break-all">{{ value }}</span>
  <span v-else class="block max-w-72 truncate" :title="String(value)">{{ value }}</span>
</template>
