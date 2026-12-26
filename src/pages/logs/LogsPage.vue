<script setup lang="ts">
import { Download, MonitorX, Pause, Play, ScrollText } from '@lucide/vue'
import { keepPreviousData, useQuery } from '@tanstack/vue-query'
import { refDebounced } from '@vueuse/core'
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute } from 'vue-router'
import { toast } from 'vue-sonner'
import type { ListParams } from '@/api/client'
import { errorMessage } from '@/api/errors'
import { logsApi, type Row } from '@/api/logs'
import { linesApi } from '@/api/ops'
import DataTable from '@/components/common/DataTable.vue'
import type { Column } from '@/components/common/data-table'
import EmptyState from '@/components/common/EmptyState.vue'
import MetricChart from '@/components/common/MetricChart.vue'
import PageHeader from '@/components/common/PageHeader.vue'
import QueryError from '@/components/common/QueryError.vue'
import { Button } from '@/components/ui/button'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Skeleton } from '@/components/ui/skeleton'
import { Switch } from '@/components/ui/switch'
import { useListState } from '@/composables/useListState'
import { useHideIps } from '@/composables/useHideIps'
import LineNow from '@/pages/lines/LineNow.vue'
import ClientDrawer from '@/pages/client-health/ClientDrawer.vue'
import { useAuthStore } from '@/stores/auth'
import AiPanel from './AiPanel.vue'
import DetectionDrawer from './DetectionDrawer.vue'
import LogCell from './LogCell.vue'
import LogSettingsView from './LogSettingsView.vue'
import NotesView from './NotesView.vue'
import RawLogView from './RawLogView.vue'
import { lineViews, RANGES, VIEWS, type FilterKey, type LogView } from './views'

/**
 * Logs area: one tab per view, the shared filter bar, paged tables, CSV, live tail, charts and the AI.
 * Inside the client page (/lines/:id) it shows only what belongs to that client.
 */
const { t } = useI18n()
const auth = useAuthStore()
const hideIps = useHideIps()
const route = useRoute()

const lineId = computed(() => Number(route.params.id) || null)
const line = useQuery({
  queryKey: computed(() => ['lines', 'one', lineId.value]),
  queryFn: () => linesApi.get(lineId.value!),
  enabled: computed(() => !!lineId.value),
  meta: { silent: true },
})
const lineName = computed(() => line.data.value?.username || `#${lineId.value}`)
const freezesOpen = ref(false)

const FILTERS: FilterKey[] = ['line_id', 'reseller_id', 'stream_id', 'node_id', 'ip', 'country', 'level']
const list = useListState({ filters: ['view', 'range', 'from', 'to', 'code', ...FILTERS] })

const views = computed(() => (lineId.value ? lineViews(lineId.value) : VIEWS).filter((v) => auth.role && v.roles.includes(auth.role) && auth.can(v.permission)))
const extra = computed<{ id: string; label?: string }[]>(() =>
  lineId.value
    ? []
    : [
        { id: 'notes' },
        ...(auth.role === 'admin' && auth.can('logs:read') ? [{ id: 'raw' }] : []),
        ...(auth.role === 'admin' && auth.can('settings:read') ? [{ id: 'settings' }] : []),
      ],
)
const tab = computed(() => list.filters.view.value || views.value[0]?.id || (lineId.value ? '' : 'notes'))
const viewName = (v: { id: string; label?: string }) => t(`logs.views.${v.label ?? v.id}`)
const view = computed<LogView | undefined>(() => views.value.find((v) => v.id === tab.value))
function pick(id: string) {
  list.set({ view: id, page: undefined, sort: undefined, q: undefined, code: undefined })
}

const defaultRange = computed(() => (lineId.value ? '7d' : '24h'))
const range = computed(() => list.filters.range.value || defaultRange.value)
function setRange(v: string) {
  list.set({ range: v === defaultRange.value ? undefined : v, from: undefined, to: undefined, page: undefined })
}

/** Query for the current view: fixed params, mapped filters, the time range. */
const params = refDebounced(
  computed<ListParams>(() => {
    const v = view.value
    if (!v) return {}
    const p: ListParams = { page: list.page.value, per_page: list.perPage.value, ...v.fixed }
    // The last sort is remembered for the page: another tab may not have that column.
    if (v.columns.some((c) => c.sortable && c.key === list.sort.value.replace(/^-/, ''))) p.sort = list.sort.value
    if (list.search.value) p.q = list.search.value
    for (const f of FILTERS) {
      const to = v.filters[f]
      const val = list.filters[f].value
      if (to && val) p[to] = val
    }
    if (list.filters.code.value && v.path === '/logs/events') p.code = list.filters.code.value
    if (v.range) {
      if (range.value === 'custom') {
        if (list.filters.from.value) p.from = new Date(list.filters.from.value).toISOString()
        if (list.filters.to.value) p.to = new Date(list.filters.to.value).toISOString()
      } else {
        p.from = new Date(Date.now() - RANGES[range.value as keyof typeof RANGES] * 3600_000).toISOString().slice(0, 16) + ':00Z'
      }
    }
    return p
  }),
  300,
)

const paused = ref(false)
const data = useQuery({
  queryKey: computed(() => ['logs', 'view', view.value?.path, params.value]),
  queryFn: () => logsApi.list(view.value!.path, params.value),
  enabled: computed(() => !!view.value),
  placeholderData: keepPreviousData,
  refetchInterval: computed(() => (view.value?.live && !paused.value ? 5000 : false)),
  meta: { silent: true },
})
const rows = computed<Row[]>(() => (data.data.value?.data ?? []).map((r, i) => ({ ...r, _k: view.value?.rowKey ? r[view.value.rowKey] : `${list.page.value}-${i}` })))
const total = computed(() => data.data.value?.meta.total ?? 0)
const columns = computed<Column[]>(() =>
  (view.value?.columns ?? []).map((c, i) => ({
    key: c.key,
    label: t(`logs.col.${c.label ?? c.key}`),
    sortable: c.sortable,
    defaultHidden: c.hidden,
    hideable: i > 0,
    mobile: i === 0 ? 'title' : 'meta',
    align: ['number', 'bytes', 'duration', 'ms'].includes(c.format) ? 'right' : undefined,
  })),
)

// Charts: events over time for error views, top hours for ranks.
const series = useQuery({
  queryKey: computed(() => ['logs', 'series', params.value]),
  queryFn: () => {
    const rest = { ...params.value }
    delete rest.page
    delete rest.per_page
    delete rest.sort
    return logsApi.series(rest)
  },
  enabled: computed(() => view.value?.chart === 'series'),
  placeholderData: keepPreviousData,
  meta: { silent: true },
})
const chartSeries = computed(() => {
  const pts = series.data.value?.points ?? []
  return [
    { name: t('logs.chart.total'), data: pts.map((p) => [new Date(p.t).getTime(), p.total] as [number, number]) },
    { name: t('logs.chart.errors'), data: pts.map((p) => [new Date(p.t).getTime(), p.error] as [number, number]) },
  ]
})
const rankBars = computed(() => {
  const top = rows.value.slice(0, 10) as { name?: string; content_id?: number; hours?: number }[]
  const max = Math.max(1, ...top.map((r) => r.hours ?? 0))
  return top.map((r) => ({ name: r.name || `#${r.content_id}`, hours: r.hours ?? 0, pct: ((r.hours ?? 0) / max) * 100 }))
})

const detail = ref<{ open: boolean; lineId: number | null }>({ open: false, lineId: null })
function openRow(row: Row) {
  if (!view.value?.detection) return
  detail.value = { open: true, lineId: (row.line as { id: number }).id }
}

const exporting = ref(false)
async function exportCsv() {
  if (!view.value) return
  exporting.value = true
  try {
    const blob = await logsApi.csv(view.value.path, params.value)
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = `${lineId.value ? `${lineName.value}-` : ''}${view.value.id}.csv`
    a.click()
    URL.revokeObjectURL(a.href)
  } catch (e) {
    toast.error(errorMessage(e))
  } finally {
    exporting.value = false
  }
}

const inputClass =
  'h-10 rounded-lg border border-input bg-card px-2 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 md:h-8 dark:bg-input/30'
</script>

<template>
  <PageHeader v-if="!lineId" :title="t('nav.logs')" :description="t('logs.subtitle')">
    <template v-if="view && auth.can('ai:use')" #actions>
      <AiPanel :view="view.id" :title="viewName(view)" :query="params" />
    </template>
  </PageHeader>
  <template v-else>
    <LineNow v-if="auth.can('connections:read')" :id="lineId" />
    <div class="mb-3 flex flex-wrap items-center justify-between gap-2">
      <p class="text-sm text-muted-foreground">{{ t('logs.line.subtitle') }}</p>
      <div class="flex flex-wrap gap-2">
        <Button v-if="auth.role === 'admin' && auth.can('stats:read')" variant="outline" class="h-10 md:h-8" @click="freezesOpen = true"><MonitorX /> {{ t('logs.line.freezes') }}</Button>
        <AiPanel v-if="view && auth.can('ai:use')" :view="view.id" :title="viewName(view)" :query="params" />
      </div>
    </div>
  </template>

  <nav class="scrollbar-thin -mx-1 mb-4 flex gap-1 overflow-x-auto px-1 pb-1" :aria-label="t('logs.viewsLabel')">
    <Button
      v-for="v in [...views, ...extra]"
      :key="v.id"
      size="sm"
      :variant="tab === v.id ? 'default' : 'ghost'"
      class="shrink-0"
      :aria-current="tab === v.id ? 'page' : undefined"
      @click="pick(v.id)"
    >
      {{ viewName(v) }}
    </Button>
  </nav>

  <NotesView v-if="!lineId && tab === 'notes'" />
  <LogSettingsView v-else-if="!lineId && tab === 'settings'" />
  <RawLogView v-else-if="!lineId && tab === 'raw'" />
  <EmptyState v-else-if="!view" :icon="ScrollText" :title="t('logs.noAccess')" />
  <template v-else>
    <div class="mb-4 flex flex-wrap items-center gap-2" role="group" :aria-label="t('logs.filters')">
      <template v-if="view.range">
        <Select :model-value="range" @update:model-value="(v) => setRange(String(v))">
          <SelectTrigger class="h-10 w-auto min-w-36 md:h-8" :aria-label="t('logs.range')"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem v-for="r in [...Object.keys(RANGES), 'custom']" :key="r" :value="r">{{ t(`logs.ranges.${r}`) }}</SelectItem>
          </SelectContent>
        </Select>
        <template v-if="range === 'custom'">
          <input v-model="list.filters.from.value" type="datetime-local" :class="inputClass" :aria-label="t('logs.from')" />
          <input v-model="list.filters.to.value" type="datetime-local" :class="inputClass" :aria-label="t('logs.to')" />
        </template>
      </template>
      <template v-for="f in FILTERS" :key="f">
        <template v-if="view.filters[f]">
          <Select v-if="f === 'level'" :model-value="list.filters.level.value || 'all'" @update:model-value="(v) => (list.filters.level.value = v === 'all' ? '' : String(v))">
            <SelectTrigger class="h-10 w-40 md:h-8" :aria-label="t('logs.filter.level')"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">{{ t('logs.filter.allLevels') }}</SelectItem>
              <SelectItem v-for="l in ['info', 'warn', 'error']" :key="l" :value="l">{{ t(`logs.level.${l}`) }}</SelectItem>
            </SelectContent>
          </Select>
          <input
            v-else
            v-model.lazy.trim="list.filters[f].value"
            :class="[inputClass, f === 'ip' ? 'w-40' : f === 'country' ? 'w-20' : 'w-32']"
            :inputmode="f.endsWith('_id') ? 'numeric' : undefined"
            :maxlength="f === 'country' ? 2 : 64"
            :placeholder="t(`logs.filter.${f}`)"
            :aria-label="t(`logs.filter.${f}`)"
          />
        </template>
      </template>
      <div class="ml-auto flex items-center gap-2">
        <label v-if="view.live" class="flex min-h-10 items-center gap-2 text-sm text-muted-foreground md:min-h-8">
          <component :is="paused ? Pause : Play" class="size-4" aria-hidden="true" />
          <Switch :model-value="!paused" @update:model-value="(v: boolean) => (paused = !v)" /> {{ t('logs.liveTail') }}
        </label>
        <label class="flex min-h-10 items-center gap-2 text-sm text-muted-foreground md:min-h-8"><Switch v-model="hideIps" /> {{ t('logs.hideIps') }}</label>
        <Button v-if="view.csv" variant="outline" size="sm" :disabled="exporting" @click="exportCsv"><Download /> {{ t('logs.csv') }}</Button>
      </div>
    </div>

    <section v-if="view.chart === 'series'" class="mb-4 rounded-xl border bg-card p-4">
      <Skeleton v-if="series.isPending.value" class="h-[220px] w-full" />
      <MetricChart v-else kind="line" :series="chartSeries" :height="220" :label="t('logs.chart.label')" :summary="t('logs.chart.summary', { n: total })" />
      <div v-if="series.data.value?.top_codes.length" class="mt-3 flex flex-wrap gap-2 text-xs">
        <span class="text-muted-foreground">{{ t('logs.chart.topCodes') }}</span>
        <button v-for="c in series.data.value.top_codes" :key="c.key" type="button" class="rounded-md bg-muted px-2 py-0.5 font-mono hover:bg-accent" @click="list.filters.code.value = list.filters.code.value === c.key ? '' : c.key">
          {{ c.key || '-' }} · {{ c.n }}
        </button>
      </div>
    </section>
    <section v-if="view.chart === 'ranks' && rankBars.length" class="mb-4 space-y-1.5 rounded-xl border bg-card p-4" :aria-label="t('logs.chart.ranks')">
      <div v-for="b in rankBars" :key="b.name" class="grid grid-cols-[minmax(0,12rem)_1fr_auto] items-center gap-3 text-sm">
        <span class="truncate">{{ b.name }}</span>
        <span class="h-2 rounded-full bg-muted"><span class="block h-full rounded-full bg-primary" :style="{ width: `${b.pct}%` }" /></span>
        <span class="tabular text-muted-foreground">{{ t('logs.chart.hours', { n: Math.round(b.hours) }) }}</span>
      </div>
    </section>

    <QueryError v-if="data.isError.value && !data.data.value" :error="data.error.value" @retry="data.refetch()" />
    <DataTable
      v-else
      :key="view.id"
      v-model:page="list.page.value"
      v-model:per-page="list.perPage.value"
      v-model:sort="list.sort.value"
      v-model:search="list.search.value"
      :columns="columns"
      :rows="rows"
      row-key="_k"
      :total="total"
      :loading="data.isPending.value"
      :refreshing="data.isPlaceholderData.value"
      :storage-key="`${lineId ? 'line-logs' : 'logs'}-${view.id}`"
      :label="viewName(view)"
      :search-placeholder="t('logs.search')"
    >
      <template v-for="c in view.columns" :key="c.key" #[`cell-${c.key}`]="{ row }">
        <button v-if="view.detection && c.key === 'line'" type="button" class="text-left font-medium hover:underline" @click="openRow(row)">
          {{ (row.line as { username: string }).username }}
        </button>
        <LogCell v-else :format="c.format" :value="row[c.key]" :row="row" />
      </template>
      <template v-if="view.detection" #actions="{ row }">
        <Button size="sm" variant="outline" @click="openRow(row)">{{ t('logs.detect.open') }}</Button>
      </template>
      <template #empty>
        <EmptyState :icon="ScrollText" :title="t('logs.empty')" :description="t('logs.emptyHelp')" />
      </template>
    </DataTable>
    <DetectionDrawer v-if="view.detection" v-model:open="detail.open" :kind="view.detection" :line-id="detail.lineId" />
  </template>
  <ClientDrawer v-if="lineId" :id="freezesOpen ? lineId : null" :hours="168" @close="freezesOpen = false" />
</template>
