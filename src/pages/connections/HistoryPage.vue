<script setup lang="ts">
import { History } from '@lucide/vue'
import { keepPreviousData, useQuery } from '@tanstack/vue-query'
import { refDebounced } from '@vueuse/core'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { RouterLink } from 'vue-router'
import { opsNodesApi, statsApi } from '@/api/ops'
import DataTable from '@/components/common/DataTable.vue'
import type { Column } from '@/components/common/data-table'
import EmptyState from '@/components/common/EmptyState.vue'
import PageHeader from '@/components/common/PageHeader.vue'
import QueryError from '@/components/common/QueryError.vue'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Switch } from '@/components/ui/switch'
import { useFormat } from '@/composables/useFormat'
import { useListState } from '@/composables/useListState'
import { maskIp } from '@/lib/ops'
import CountryFlag from '@/components/common/CountryFlag.vue'
import OpenTime from '@/components/common/OpenTime.vue'
import { useHideIps } from '@/composables/useHideIps'

/** Finished sessions from GET /history/connections. The range and filters live in the URL. */
const { t } = useI18n()
const fmt = useFormat()

const RANGES = { '1d': 1, '7d': 7, '30d': 30 } as const
type Range = keyof typeof RANGES
const list = useListState({ filters: ['node_id', 'content_kind', 'host', 'range'], perPage: 50 })
const range = computed<Range>(() => (list.filters.range.value in RANGES ? (list.filters.range.value as Range) : '7d'))
const params = refDebounced(
  computed(() => {
    const p: Record<string, string | number> = { ...list.params.value }
    delete p.range
    return { ...p, from: new Date(Date.now() - RANGES[range.value] * 86400_000).toISOString().slice(0, 13) + ':00:00Z' }
  }),
  250,
)
const hideIps = useHideIps()

const history = useQuery({
  queryKey: computed(() => ['history', params.value]),
  queryFn: () => statsApi.history(params.value),
  placeholderData: keepPreviousData,
  meta: { silent: true },
})
const rows = computed(() => history.data.value?.data ?? [])
const total = computed(() => history.data.value?.meta.total ?? 0)

const nodes = useQuery({ queryKey: ['nodes', 'all'], queryFn: () => opsNodesApi.list({ per_page: 200 }).then((r) => r.data), meta: { silent: true } })
const nodeName = (id: number | null | undefined) => (id ? (nodes.data.value?.find((n) => n.id === id)?.name ?? `#${id}`) : '-')

const columns = computed<Column[]>(() => [
  { key: 'line', label: t('ops.conns.line'), mobile: 'title', hideable: false },
  { key: 'content_name', label: t('ops.conns.watching'), mobile: 'meta' },
  { key: 'node_id', label: t('ops.conns.node'), mobile: 'meta' },
  { key: 'ip', label: t('ops.conns.ip'), mobile: 'meta' },
  { key: 'host', label: t('ops.conns.domain'), mobile: false },
  { key: 'user_agent', label: t('ops.conns.player'), mobile: false, defaultHidden: true },
  { key: 'started_at', label: t('ops.history.started'), sortable: true, mobile: 'meta' },
  { key: 'duration_s', label: t('ops.conns.duration'), sortable: true, mobile: 'meta', align: 'right' },
  { key: 'bytes_out', label: t('ops.history.sent'), sortable: true, mobile: 'meta', align: 'right' },
  { key: 'end_reason', label: t('ops.history.ended'), mobile: false },
  { key: 'open_time', label: t('ops.conns.openTime'), mobile: false, align: 'right' },
])

// Every domain of every server, for the domain filter.
const domains = computed(() => [...new Set((nodes.data.value ?? []).flatMap((n) => n.domains ?? []).filter((d) => !d.startsWith('wildcard.')))].sort())
const filterValue = (f: 'node_id' | 'content_kind' | 'host') => list.filters[f].value || 'all'
const setFilter = (f: 'node_id' | 'content_kind' | 'host' | 'range', v: unknown) => (list.filters[f].value = v === 'all' ? '' : String(v))
</script>

<template>
  <PageHeader :title="t('nav.connectionHistory')" :description="t('ops.history.subtitle')" />

  <QueryError v-if="history.isError.value && !history.data.value" :error="history.error.value" @retry="history.refetch()" />
  <DataTable
    v-else
    v-model:page="list.page.value"
    v-model:per-page="list.perPage.value"
    v-model:sort="list.sort.value"
    v-model:search="list.search.value"
    :columns="columns"
    :rows="rows"
    row-key="session_id"
    :total="total"
    :loading="history.isPending.value"
    :refreshing="history.isPlaceholderData.value"
    storage-key="history"
    :label="t('nav.connectionHistory')"
    :search-placeholder="t('ops.history.searchPlaceholder')"
  >
    <template #toolbar>
      <Select :model-value="range" @update:model-value="(v) => setFilter('range', v === '7d' ? '' : v)">
        <SelectTrigger class="h-10 w-40 md:h-8" :aria-label="t('ops.history.range')"><SelectValue /></SelectTrigger>
        <SelectContent>
          <SelectItem v-for="r in Object.keys(RANGES)" :key="r" :value="r">{{ t(`ops.history.ranges.${r}`) }}</SelectItem>
        </SelectContent>
      </Select>
      <Select :model-value="filterValue('node_id')" @update:model-value="(v) => setFilter('node_id', v)">
        <SelectTrigger class="h-10 w-40 md:h-8" :aria-label="t('ops.conns.node')"><SelectValue /></SelectTrigger>
        <SelectContent>
          <SelectItem value="all">{{ t('ops.conns.allNodes') }}</SelectItem>
          <SelectItem v-for="n in nodes.data.value ?? []" :key="n.id" :value="String(n.id)">{{ n.name || n.hostname }}</SelectItem>
        </SelectContent>
      </Select>
      <Select v-if="domains.length > 1" :model-value="filterValue('host')" @update:model-value="(v) => setFilter('host', v)">
        <SelectTrigger class="h-10 w-48 md:h-8" :aria-label="t('ops.conns.domain')"><SelectValue /></SelectTrigger>
        <SelectContent>
          <SelectItem value="all">{{ t('ops.conns.allDomains') }}</SelectItem>
          <SelectItem v-for="d in domains" :key="d" :value="d">{{ d }}</SelectItem>
        </SelectContent>
      </Select>
      <Select :model-value="filterValue('content_kind')" @update:model-value="(v) => setFilter('content_kind', v)">
        <SelectTrigger class="h-10 w-36 md:h-8" :aria-label="t('ops.conns.kind')"><SelectValue /></SelectTrigger>
        <SelectContent>
          <SelectItem value="all">{{ t('ops.conns.allKinds') }}</SelectItem>
          <SelectItem v-for="k in ['live', 'radio', 'movie', 'episode']" :key="k" :value="k">{{ t(`ops.conns.kinds.${k}`) }}</SelectItem>
        </SelectContent>
      </Select>
      <label class="flex min-h-10 items-center gap-2 text-sm text-muted-foreground md:min-h-8"><Switch v-model="hideIps" /> {{ t('ops.conns.hideIps') }}</label>
    </template>

    <template #cell-line="{ row }">
      <RouterLink v-if="row.line.id" :to="`/lines/${row.line.id}`" class="font-medium hover:underline">{{ row.line.username || `#${row.line.id}` }}</RouterLink>
      <span v-else class="text-muted-foreground">-</span>
    </template>
    <template #cell-content_name="{ row }">
      <span class="block max-w-48 truncate">{{ row.content_name || t('ops.history.deleted') }}</span>
      <span class="text-xs text-muted-foreground">{{ t(`ops.conns.kinds.${row.content_kind}`) }} · {{ row.output?.toUpperCase() }}</span>
    </template>
    <template #cell-node_id="{ row }">
      <RouterLink v-if="row.node_id" :to="`/nodes/${row.node_id}`" class="hover:underline">{{ nodeName(row.node_id) }}</RouterLink>
      <span v-else class="text-muted-foreground">-</span>
    </template>
    <template #cell-ip="{ row }">
      <span v-if="row.ip" class="inline-flex items-center gap-1.5 font-mono text-[13px]">
        <CountryFlag :code="row.country_code" />
        <span class="break-all">{{ hideIps ? maskIp(row.ip) : row.ip }}</span>
      </span>
      <span v-else class="inline-flex items-center gap-1.5 text-muted-foreground">
        <CountryFlag :code="row.country_code" />{{ t('ops.conns.ipHidden') }}
      </span>
      <span v-if="row.isp || row.asn" class="block max-w-56 truncate text-xs text-muted-foreground" :title="row.isp ?? undefined">{{ row.isp }}<template v-if="row.isp && row.asn"> · </template><template v-if="row.asn">AS{{ row.asn }}</template></span>
    </template>
    <template #cell-host="{ row }">
      <span class="font-mono text-xs">{{ row.host || '-' }}</span>
    </template>
    <template #cell-user_agent="{ row }">
      <span class="block max-w-56 truncate text-muted-foreground" :title="row.user_agent">{{ row.user_agent || '-' }}</span>
    </template>
    <template #cell-started_at="{ row }">
      <time :datetime="row.started_at" class="tabular">{{ fmt.dateTime(row.started_at) }}</time>
    </template>
    <template #cell-duration_s="{ row }">
      <span class="tabular">{{ fmt.duration(row.duration_s ?? 0) }}</span>
    </template>
    <template #cell-bytes_out="{ row }">
      <span class="tabular">{{ fmt.bytes(row.bytes_out) }}</span>
    </template>
    <template #cell-end_reason="{ row }">
      <span class="text-muted-foreground">{{ row.end_reason ? t(`ops.history.endReasons.${row.end_reason}`, row.end_reason) : '-' }}</span>
    </template>

    <template #cell-open_time="{ row }">
      <OpenTime :control-ms="row.control_ms" :node-ms="row.node_first_byte_ms" />
    </template>

    <template #empty>
      <EmptyState :icon="History" :title="t('ops.history.empty')" :description="t('ops.history.emptyBody')" class="border-0" />
    </template>
  </DataTable>
</template>
