<script setup lang="ts">
import { Activity, CircleAlert, Copy, Cpu, Gauge, HardDrive, Info, MemoryStick, Settings2, Trash2, TriangleAlert, Tv, Wand2 } from '@lucide/vue'
import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/vue-query'
import { useIntervalFn } from '@vueuse/core'
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { RouterLink, useRoute, useRouter } from 'vue-router'
import { toast } from 'vue-sonner'
import { api, ApiError } from '@/api/client'
import { opsNodesApi } from '@/api/ops'
import type { NodeStreamRow, TuningSuggestion } from '@/api/types'
import DataTable from '@/components/common/DataTable.vue'
import type { Column } from '@/components/common/data-table'
import Markdown from '@/components/common/Markdown.vue'
import MetricChart, { type MetricSeries } from '@/components/common/MetricChart.vue'
import PageHeader from '@/components/common/PageHeader.vue'
import QueryError from '@/components/common/QueryError.vue'
import StatCard from '@/components/common/StatCard.vue'
import StatusBadge, { type Status } from '@/components/common/StatusBadge.vue'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'
import { confirm } from '@/composables/useConfirm'
import { useFormat } from '@/composables/useFormat'
import { useListState } from '@/composables/useListState'
import { copyText } from '@/lib/ops'
import NodeAiExplain from './NodeAiExplain.vue'
import NodeDomainsCard from './NodeDomainsCard.vue'
import NodeCapacityCard from './NodeCapacityCard.vue'
import NodeFfmpegCard from './NodeFfmpegCard.vue'
import NodePythonCard from './NodePythonCard.vue'
import NodeMachineCard from './NodeMachineCard.vue'
import NodeUpdateCard from './NodeUpdateCard.vue'
import { nodeStatus } from './nodeStatus'
import SkeletonChart from '@/components/common/skeletons/SkeletonChart.vue'

const { t, te } = useI18n()
const fmt = useFormat()
const route = useRoute()
const router = useRouter()
const qc = useQueryClient()
const id = computed(() => Number(route.params.id))

const node = useQuery({
  queryKey: computed(() => ['node', id.value]),
  queryFn: () => opsNodesApi.get(id.value),
  refetchInterval: 10_000,
  meta: { silent: true },
})
const n = computed(() => node.data.value)
const name = computed(() => n.value?.name || n.value?.hostname || `#${id.value}`)
const live = computed(() => n.value?.live ?? {})

// Charts: range in the URL (?range=1h|24h|7d).
const RANGES = ['1h', '24h', '7d'] as const
type Range = (typeof RANGES)[number]
const list = useListState({ filters: ['state', 'range'], perPage: 25 })
const range = computed<Range>({
  get: () => (RANGES.includes(list.filters.range.value as Range) ? (list.filters.range.value as Range) : '24h'),
  set: (v) => list.set({ range: v === '24h' ? undefined : v }),
})
const rangeMs = { '1h': 3600_000, '24h': 86400_000, '7d': 7 * 86400_000 }
const stats = useQuery({
  queryKey: computed(() => ['node', id.value, 'stats', range.value]),
  queryFn: () => opsNodesApi.stats(id.value, new Date(Date.now() - rangeMs[range.value]).toISOString(), new Date().toISOString()),
  refetchInterval: 30_000,
  placeholderData: keepPreviousData,
  meta: { silent: true },
})
const byName = (names: string[], scale = 1): MetricSeries[] =>
  (stats.data.value?.series ?? [])
    .filter((s) => names.includes(s.name))
    .map((s) => ({ name: te(`ops.nodes.series.${s.name}`) ? t(`ops.nodes.series.${s.name}`) : s.name, data: s.points.map((p) => [new Date(p.t).getTime(), p.v * scale] as [number, number]) }))
const charts = computed(() => [
  { key: 'cpu', title: t('ops.nodes.charts.cpuRam'), unit: 'percent' as const, series: byName(['cpu_pct', 'mem_pct'], 0.01) },
  { key: 'net', title: t('ops.nodes.network'), unit: 'bitrate' as const, series: byName(['tx_mbps', 'rx_mbps'], 1e6) },
  { key: 'clients', title: t('dashboard.nodes.clients'), unit: 'number' as const, series: byName(['clients']) },
])
function chartSummary(series: MetricSeries[], unit: 'percent' | 'bitrate' | 'number') {
  const f = unit === 'percent' ? (v: number) => fmt.percent(v, 0) : unit === 'bitrate' ? fmt.bitrate : fmt.number
  return series
    .map((s) => {
      // No points: say so. A [0, 0] seed used to print the peak at 1969 (time 0).
      const first = s.data[0]
      if (!first) return t('ops.nodes.charts.noPeak', { name: s.name })
      const max = s.data.reduce((a, b) => (b[1] > a[1] ? b : a), first)
      return t('ops.nodes.charts.peak', { name: s.name, value: f(max[1]), time: fmt.dateTime(max[0]) })
    })
    .join(' ')
}

// Streams on node
const streams = useQuery({
  queryKey: computed(() => ['node', id.value, 'streams', list.params.value]),
  queryFn: () => opsNodesApi.streams(id.value, { page: list.page.value, per_page: list.perPage.value, state: list.filters.state.value || undefined }),
  placeholderData: keepPreviousData,
  refetchInterval: 15_000,
  meta: { silent: true },
})
const streamCols = computed<Column[]>(() => [
  { key: 'name', label: t('ops.nodes.streamName'), mobile: 'title', hideable: false },
  { key: 'state', label: t('ops.nodes.status'), mobile: 'badge' },
  { key: 'role', label: t('ops.nodes.role'), mobile: 'meta' },
  { key: 'clients', label: t('dashboard.nodes.clients'), align: 'right', mobile: 'meta' },
  { key: 'bitrate', label: t('ops.conns.bitrate'), align: 'right', mobile: 'meta' },
  { key: 'uptime', label: t('ops.nodes.uptime'), align: 'right', mobile: 'meta' },
])
const streamState = (s?: string): Status =>
  s === 'running' ? 'online' : s === 'fallback' ? 'backup' : s === 'offline_video' ? 'offline_video' : s === 'starting' ? 'starting' : s === 'idle' ? 'idle' : s === 'stopped' ? 'disabled' : 'error'
const stateReason = (s?: string) => (s === 'fallback' ? t('ops.nodes.fallback') : s === 'frozen' ? t('ops.nodes.frozen') : undefined)
const roleText = (r: NodeStreamRow) => (r.parent_node_id ? t('ops.nodes.childOf', { id: r.parent_node_id }) : t('ops.nodes.root'))

// Tuning
const tuning = useQuery({ queryKey: computed(() => ['node', id.value, 'tuning']), queryFn: () => opsNodesApi.tuning(id.value), meta: { silent: true } })
const sevIcon = { critical: CircleAlert, warning: TriangleAlert, info: Info }
const sevCls = {
  critical: 'border-destructive/30 bg-destructive/5 text-destructive',
  warning: 'border-warning/40 bg-warning/8 text-warning-foreground dark:text-warning',
  info: 'border-info/30 bg-info/5 text-info',
}
async function apply(s: TuningSuggestion) {
  const a = s.action
  if (!a?.path) return
  const ok = await confirm({ title: t('ops.nodes.tuning.applyTitle', { title: s.title }), description: t('ops.nodes.tuning.applyBody'), confirmText: t('ops.nodes.tuning.apply') })
  if (!ok) return
  const method = (a.method?.toUpperCase() ?? 'POST') as 'POST' | 'PUT' | 'PATCH' | 'DELETE'
  await api(a.path.replace(/^\/api\/v1/, ''), { method, body: a.body })
  toast.success(t('ops.nodes.tuning.applied'))
  void qc.invalidateQueries({ queryKey: ['node', id.value] })
}
async function copyAction(s: TuningSuggestion) {
  await copyText(JSON.stringify(s.action, null, 2))
  toast.success(t('toast.copied'))
}

async function remove() {
  const ok = await confirm({
    title: t('ops.nodes.removeTitle', { name: name.value }),
    description: t('ops.nodes.removeBody', { count: live.value.clients ?? 0 }, live.value.clients ?? 0),
    confirmText: t('ops.nodes.remove'),
    destructive: true,
  })
  if (!ok) return
  try {
    await opsNodesApi.remove(id.value)
  } catch (e) {
    if (!(e instanceof ApiError && e.status === 409)) throw e
    const force = await confirm({ title: t('ops.nodes.forceTitle'), description: t('ops.nodes.forceBody'), confirmText: t('ops.nodes.forceRemove'), destructive: true })
    if (!force) return
    await opsNodesApi.remove(id.value, true)
  }
  toast.success(t('ops.nodes.removed', { name: name.value }))
  void qc.invalidateQueries({ queryKey: ['nodes'] })
  void router.push('/nodes')
}

const now = ref(Date.now())
useIntervalFn(() => (now.value = Date.now()), 1000)
// Where viewers are sent: a wrong port shows up here at a glance (persona-owner bug 4).
// Apps reach the client API over https (Cloudflare), so play links point to
// the node's https port; no port when it is the standard one.
const clientUrl = computed(() => {
  if (!n.value) return ''
  const host = n.value.public_host || n.value.hostname || '127.0.0.1'
  const p = n.value.https_port
  return p ? `https://${host}${p === 443 ? '' : `:${p}`}` : `http://${host}:${n.value.http_port ?? 80}`
})
const linkSpeed = computed(() => (live.value.interfaces ?? []).reduce((a, i) => a + (i.speed_mbps ?? 0), 0))
</script>

<template>
  <QueryError v-if="node.isError.value && !n" :error="node.error.value" @retry="node.refetch()" />
  <template v-else>
    <PageHeader :title="n ? name : ''">
      <template #meta>
        <Skeleton v-if="!n" class="h-5 w-64" />
        <div v-else class="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-sm text-muted-foreground">
          <StatusBadge :status="nodeStatus(n.status)" :reason="n.status === 'maintenance' ? t('ops.nodes.states.maintenance') : undefined" />
          <span :title="t('ops.nodes.clientUrlHint')">{{ t('ops.nodes.clientUrl', { url: clientUrl }) }}</span>
          <span>{{ t('ops.nodes.agent', { version: n.agent_version }) }}</span>
          <span v-if="n.ffmpeg_versions.length">FFmpeg {{ n.ffmpeg_versions.join(', ') }}</span>
          <span v-if="live.uptime_s">{{ t('ops.nodes.up', { time: fmt.duration(live.uptime_s) }) }}</span>
          <span v-if="n.last_seen_at">
            <time :datetime="n.last_seen_at" :title="fmt.dateTime(n.last_seen_at)">{{ t('ops.nodes.heartbeat', { when: fmt.relative(n.last_seen_at, now) }) }}</time>
          </span>
        </div>
      </template>
      <template v-if="n" #actions>
        <NodeAiExplain :node-id="id" :name="name" />
        <Button variant="outline" class="h-10 md:h-8" as-child><RouterLink :to="`/node-settings/${id}`"><Settings2 /> {{ t('ops.nodes.settings.title') }}</RouterLink></Button>
        <Button variant="destructive" class="h-10 md:h-8" @click="remove"><Trash2 /> {{ t('ops.nodes.remove') }}</Button>
      </template>
    </PageHeader>

    <NodeUpdateCard v-if="n?.update" :node="n" :update="n.update" />

    <!-- Live tiles -->
    <section :aria-label="t('ops.nodes.live')" class="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-3 xl:grid-cols-6">
      <StatCard :label="t('dashboard.nodes.cpu')" :value="fmt.percent((live.cpu_pct ?? 0) / 100, 0)" :hint="live.load1 !== undefined ? t('ops.nodes.load', { value: fmt.number(live.load1, { maximumFractionDigits: 2 }), cores: n?.cpu_cores ?? '?' }) : undefined" :icon="Cpu" :loading="!n" />
      <StatCard :label="t('dashboard.nodes.ram')" :value="fmt.percent((live.mem_pct ?? 0) / 100, 0)" :hint="n?.mem_bytes ? t('ops.nodes.of', { total: fmt.bytes(n.mem_bytes) }) : undefined" :icon="MemoryStick" :loading="!n" />
      <StatCard
        :label="t('ops.nodes.out')"
        :value="fmt.bitrate((live.tx_mbps ?? 0) * 1e6)"
        :hint="linkSpeed ? t('ops.nodes.ofLink', { pct: fmt.percent((live.tx_mbps ?? 0) / linkSpeed, 0), link: fmt.bitrate(linkSpeed * 1e6) }) : t('ops.nodes.inValue', { value: fmt.bitrate((live.rx_mbps ?? 0) * 1e6) })"
        :icon="Gauge"
        :loading="!n"
      />
      <StatCard
        :label="t('ops.nodes.disk')"
        :value="fmt.percent((live.disk_pct ?? 0) / 100, 0)"
        :hint="live.archive ? t(live.archive.quota_bytes ? 'ops.nodes.archiveUseQuota' : 'ops.nodes.archiveUse', { used: fmt.bytes(live.archive.used_bytes), quota: fmt.bytes(live.archive.quota_bytes), free: fmt.bytes(live.archive.free_bytes) }) : undefined"
        :icon="HardDrive"
        :loading="!n"
      />
      <StatCard :label="t('dashboard.nodes.clients')" :value="fmt.number(live.clients ?? 0)" :icon="Activity" :loading="!n" :to="{ path: '/connections', query: { node_id: id } }" />
      <StatCard
        :label="t('ops.nodes.streams')"
        :value="fmt.number(live.streams_running ?? 0)"
        :hint="live.streams_error ? t('ops.nodes.errors', { count: live.streams_error }, live.streams_error) : undefined"
        :icon="Tv"
        :loading="!n"
      />
    </section>

    <!-- Charts -->
    <section class="mb-6">
      <div class="mb-3 flex items-center justify-between gap-2">
        <h2 class="text-base font-semibold">{{ t('ops.nodes.charts.title') }}</h2>
        <div class="inline-flex rounded-lg border bg-card p-0.5" role="group" :aria-label="t('dashboard.range')">
          <button
            v-for="r in RANGES"
            :key="r"
            type="button"
            :aria-pressed="range === r"
            :class="['h-9 rounded-md px-3 text-[13px] font-medium transition-colors md:h-7', range === r ? 'bg-primary text-primary-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground']"
            @click="range = r"
          >
            {{ t(`ops.nodes.ranges.${r}`) }}
          </button>
        </div>
      </div>
      <QueryError v-if="stats.isError.value && !stats.data.value" compact :error="stats.error.value" @retry="stats.refetch()" />
      <div v-else class="grid gap-4 xl:grid-cols-3">
        <Card v-for="c in charts" :key="c.key">
          <CardHeader><CardTitle>{{ c.title }}</CardTitle></CardHeader>
          <CardContent>
            <SkeletonChart v-if="stats.isPending.value" :height="200" />
            <p v-else-if="!c.series.length" class="grid h-[200px] place-items-center text-sm text-muted-foreground">{{ t('ops.dash.noData') }}</p>
            <MetricChart v-else :series="c.series" :unit="c.unit" kind="line" :height="200" :label="c.title" :summary="chartSummary(c.series, c.unit)" />
          </CardContent>
        </Card>
      </div>
    </section>

    <NodeDomainsCard v-if="n" :node-id="id" />
    <NodeCapacityCard v-if="n" :node="n" />
    <NodeFfmpegCard v-if="n && n.role !== 'proxy'" :node="n" />
    <NodePythonCard v-if="n && n.role !== 'proxy'" :node="n" />
    <NodeMachineCard v-if="n" :node="n" />

    <!-- Tuning -->
    <section class="mb-6" :aria-labelledby="'tuning-h'">
      <h2 id="tuning-h" class="mb-1 text-base font-semibold">{{ t('ops.nodes.tuning.title') }}</h2>
      <p class="mb-3 text-sm text-muted-foreground">{{ t('ops.nodes.tuning.subtitle') }}</p>
      <QueryError v-if="tuning.isError.value" compact :error="tuning.error.value" @retry="tuning.refetch()" />
      <div v-else-if="tuning.isPending.value" class="grid gap-3 lg:grid-cols-2"><Skeleton v-for="i in 2" :key="i" class="h-28 rounded-xl" /></div>
      <p v-else-if="!tuning.data.value?.length" class="rounded-xl border border-success/25 bg-success/8 px-4 py-3 text-sm font-medium text-success">{{ t('ops.nodes.tuning.none') }}</p>
      <ul v-else class="grid gap-3 lg:grid-cols-2">
        <li v-for="s in tuning.data.value" :key="s.id" class="flex flex-col gap-2 rounded-xl border bg-card p-4">
          <div class="flex items-start gap-2">
            <span :class="['inline-flex shrink-0 items-center gap-1 rounded-full border px-2 py-0.5 text-xs font-medium', sevCls[s.severity]]">
              <component :is="sevIcon[s.severity]" class="size-3.5" aria-hidden="true" /> {{ t(`ops.nodes.tuning.severity.${s.severity}`) }}
            </span>
            <h3 class="text-sm font-semibold leading-snug">{{ s.title }}</h3>
          </div>
          <Markdown :source="s.detail" class="text-sm text-muted-foreground" />
          <div class="mt-auto flex flex-wrap gap-2 pt-1">
            <Button v-if="s.action?.path" size="sm" class="h-10 md:h-7" @click="apply(s)"><Wand2 /> {{ t('ops.nodes.tuning.apply') }}</Button>
            <Button v-if="s.action" variant="outline" size="sm" class="h-10 md:h-7" @click="copyAction(s)"><Copy /> {{ t('ops.nodes.tuning.copy') }}</Button>
            <NodeAiExplain :node-id="id" :name="name" size="sm" :question="s.title" :label="t('ops.nodes.ai.short')" />
          </div>
        </li>
      </ul>
    </section>

    <!-- Streams on this node -->
    <section :aria-labelledby="'streams-h'">
      <h2 id="streams-h" class="mb-3 text-base font-semibold">{{ t('ops.nodes.streamsTitle') }}</h2>
      <QueryError v-if="streams.isError.value && !streams.data.value" compact :error="streams.error.value" @retry="streams.refetch()" />
      <DataTable
        v-else
        v-model:page="list.page.value"
        v-model:per-page="list.perPage.value"
        :columns="streamCols"
        :rows="streams.data.value?.data ?? []"
        row-key="stream_id"
        :total="streams.data.value?.meta.total ?? 0"
        :loading="streams.isPending.value"
        :refreshing="streams.isPlaceholderData.value"
        storage-key="node-streams"
        :label="t('ops.nodes.streamsTitle')"
      >
        <template #cell-name="{ row }">
          <RouterLink :to="`/streams/${row.stream_id}`" class="font-medium hover:underline">{{ row.name }}</RouterLink>
        </template>
        <template #cell-state="{ row }"><StatusBadge :status="streamState(row.stats?.state)" :reason="stateReason(row.stats?.state)" size="sm" /></template>
        <template #cell-role="{ row }">{{ roleText(row) }}</template>
        <template #cell-clients="{ row }">{{ fmt.number(row.stats?.clients ?? 0) }}</template>
        <template #cell-bitrate="{ row }">{{ row.stats?.input_bitrate_kbps ? fmt.bitrate(row.stats.input_bitrate_kbps * 1000) : '-' }}</template>
        <template #cell-uptime="{ row }">{{ row.stats?.uptime_s ? fmt.duration(row.stats.uptime_s) : '-' }}</template>
        <template #empty>{{ t('ops.nodes.noStreams') }}</template>
      </DataTable>
    </section>

  </template>
</template>
