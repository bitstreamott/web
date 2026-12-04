<script setup lang="ts">
import { Cpu, FilterX, Ghost, Pause, Play, X } from '@lucide/vue'
import { useQuery } from '@tanstack/vue-query'
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { RouterLink } from 'vue-router'
import { toast } from 'vue-sonner'
import { opsNodesApi } from '@/api/ops'
import type { HostProcess, ProcessMachine } from '@/api/types'
import DataTable from '@/components/common/DataTable.vue'
import type { Column } from '@/components/common/data-table'
import EmptyState from '@/components/common/EmptyState.vue'
import PageHeader from '@/components/common/PageHeader.vue'
import QueryError from '@/components/common/QueryError.vue'
import StatusBadge from '@/components/common/StatusBadge.vue'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { confirm } from '@/composables/useConfirm'
import { useFormat } from '@/composables/useFormat'
import { useListState } from '@/composables/useListState'
import ListFilter from '../security/ListFilter.vue'
import { nodeStatus } from './nodeStatus'

/**
 * Every process of every machine: GET /processes every 10 seconds. Each machine measures itself
 * on request, so filters, sort and paging run here over that one snapshot (a few thousand rows at most).
 * Filters live in the URL like the other lists.
 */
const { t } = useI18n()
const fmt = useFormat()
const paused = ref(false)

const FILTERS = ['machine', 'type', 'user', 'state', 'cpu', 'mem'] as const
const list = useListState({ filters: [...FILTERS], perPage: 200, sort: '-cpu_pct' })
const f = list.filters
const filtered = computed(() => FILTERS.some((k) => f[k].value) || !!list.search.value)
const clearFilters = () => list.set({ ...Object.fromEntries(FILTERS.map((k) => [k, undefined])), q: undefined, page: undefined })

const q = useQuery({
  queryKey: ['nodes', 'processes', 'all'],
  queryFn: opsNodesApi.allProcesses,
  refetchInterval: () => (paused.value ? false : 10_000),
  meta: { silent: true },
})
const machines = computed(() => q.data.value?.machines ?? [])
const online = computed(() => machines.value.filter((m) => m.online))
const offline = computed(() => machines.value.filter((m) => !m.online))
const byId = computed(() => new Map(machines.value.map((m) => [m.id, m])))

function machineLabel(m: ProcessMachine) {
  if (!m.roles.includes('control')) return m.name
  return m.node_ids.length ? t('ops.procs.panelAnd', { name: m.name }) : t('ops.procs.panelOnly', { name: m.name })
}
const machineLink = (m: ProcessMachine) => (m.node_ids.length === 1 ? `/nodes/${m.node_ids[0]}` : undefined)

// Channel names: the process list only has ids.
const nodeIds = computed(() => online.value.flatMap((m) => m.node_ids))
const names = useQuery({
  queryKey: computed(() => ['nodes', 'process-names', nodeIds.value]),
  queryFn: async () => {
    const m = new Map<number, string>()
    const pages = await Promise.all(nodeIds.value.map((id) => opsNodesApi.streams(id, { per_page: 500 }).catch(() => null)))
    for (const r of pages) for (const s of r?.data ?? []) if (s.stream_id != null && s.name) m.set(s.stream_id, s.name)
    return m
  },
  enabled: computed(() => nodeIds.value.length > 0),
  staleTime: 60_000,
  meta: { silent: true },
})
const streamName = (id: number) => names.data.value?.get(id) || t('ops.procs.streamId', { id })

type Kind = 'bitstream' | 'ffmpeg' | 'ghost' | 'system'
type Row = HostProcess & { key: string; machine: string; io: number | null; kind: Kind }
const kindOf = (p: HostProcess): Kind => (p.ghost ? 'ghost' : p.role && p.role !== 'ffmpeg' ? 'bitstream' : p.role === 'ffmpeg' || p.name.startsWith('ffmpeg') ? 'ffmpeg' : 'system')

const all = computed<Row[]>(() =>
  online.value.flatMap((m) =>
    m.processes.map((p) => ({
      ...p,
      key: `${m.id}:${p.pid}`,
      machine: m.id,
      io: p.read_bps == null ? null : p.read_bps + (p.write_bps ?? 0),
      kind: kindOf(p),
    })),
  ),
)
const shown = computed(() => {
  const s = list.search.value.trim().toLowerCase()
  const cpu = Number(f.cpu.value) || 0
  const mem = (Number(f.mem.value) || 0) * 2 ** 20
  return all.value.filter(
    (p) =>
      (!f.machine.value || p.machine === f.machine.value) &&
      (!f.type.value || p.kind === f.type.value) &&
      (!f.user.value || p.user === f.user.value) &&
      (!f.state.value || p.state === f.state.value) &&
      p.cpu_pct >= cpu &&
      p.mem_bytes >= mem &&
      (!s || String(p.pid) === s || p.name.toLowerCase().includes(s) || p.cmd.toLowerCase().includes(s)),
  )
})
const SORT: Record<string, (p: Row) => number | string> = {
  cpu_pct: (p) => p.cpu_pct,
  mem_bytes: (p) => p.mem_bytes,
  io: (p) => p.io ?? -1,
  pid: (p) => p.pid,
  name: (p) => p.name.toLowerCase(),
  user: (p) => p.user,
  started_at: (p) => p.started_at ?? '',
}
const sorted = computed(() => {
  const desc = list.sort.value.startsWith('-')
  const key = SORT[list.sort.value.replace(/^-/, '')] ?? SORT.cpu_pct!
  return [...shown.value].sort((a, b) => {
    const x = key(a)
    const y = key(b)
    return (x < y ? -1 : x > y ? 1 : a.pid - b.pid) * (desc ? -1 : 1)
  })
})
const rows = computed(() => sorted.value.slice((list.page.value - 1) * list.perPage.value, list.page.value * list.perPage.value))
const SHOW_ALL = 5000

const users = computed(() => [...new Set(all.value.filter((p) => !f.machine.value || p.machine === f.machine.value).map((p) => p.user))].filter(Boolean).sort())
const STATES = ['running', 'sleeping', 'disk_wait', 'zombie', 'stopped', 'idle', 'other'] as const
const CPU_MIN = [1, 5, 10, 25, 50]
const MEM_MIN = [50, 100, 500, 1024, 4096] // MiB

const totals = (m: ProcessMachine) => ({
  cpu: m.processes.reduce((s, p) => s + p.cpu_pct, 0),
  mem: m.processes.reduce((s, p) => s + p.mem_bytes, 0),
})
const now = computed(() => (q.data.value ? Date.parse(q.data.value.generated_at) : Date.now()))
const upFor = (iso: string | null) => (iso ? fmt.duration(Math.max(0, (now.value - Date.parse(iso)) / 1000)) : '-')
const perSec = (v: number) => fmt.bytes(v)

// Ghosts: an ffmpeg no node runs (crash leftovers, an old install, other software). The node
// stops the ones of its own user; it is not root, so others only show up.
const ghosts = computed(() => all.value.filter((p) => p.ghost))
const killable = computed(() => ghosts.value.filter((p) => p.killable))
const killing = ref(new Set<string>())
const nodeOf = (p: Row) => byId.value.get(p.machine)?.node_ids[0]
async function kill(rows: Row[]) {
  for (const p of rows) killing.value.add(p.key)
  try {
    const res = await Promise.allSettled(rows.map((p) => opsNodesApi.killProcess(nodeOf(p)!, p.pid)))
    const ok = res.filter((r) => r.status === 'fulfilled').length
    if (ok) toast.success(t('ops.procs.killed', { count: ok }, ok))
  } finally {
    for (const p of rows) killing.value.delete(p.key)
    setTimeout(() => void q.refetch(), 3500) // SIGKILL follows SIGTERM after 3 s
  }
}
async function killOne(p: Row) {
  if (await confirm({ title: t('ops.procs.killTitle', { pid: p.pid }), description: t('ops.procs.killBody'), confirmText: t('ops.procs.kill'), destructive: true })) await kill([p])
}
async function killAll() {
  const n = killable.value.length
  if (await confirm({ title: t('ops.procs.killAllTitle', { count: n }, n), description: t('ops.procs.killBody'), confirmText: t('ops.procs.killAll'), destructive: true }))
    await kill(killable.value)
}

const columns = computed<Column[]>(() => [
  { key: 'name', label: t('ops.procs.name'), sortable: true, mobile: 'title', hideable: false, class: 'min-w-40' },
  { key: 'cpu_pct', label: t('ops.procs.cpu'), sortable: true, align: 'right', mobile: 'badge', hideable: false },
  { key: 'machine', label: t('ops.procs.machine'), mobile: 'meta' },
  { key: 'pid', label: t('ops.procs.pid'), sortable: true, mobile: 'meta' },
  { key: 'user', label: t('ops.procs.user'), sortable: true, mobile: 'meta' },
  { key: 'mem_bytes', label: t('ops.procs.mem'), sortable: true, align: 'right', mobile: 'meta' },
  { key: 'io', label: t('ops.procs.io'), sortable: true, align: 'right', mobile: 'meta' },
  { key: 'state', label: t('ops.procs.state'), mobile: 'meta' },
  { key: 'started_at', label: t('ops.procs.started'), sortable: true, mobile: 'meta' },
  { key: 'cmd', label: t('ops.procs.cmd'), mobile: false, class: 'max-w-md' },
])
</script>

<template>
  <PageHeader :title="t('nav.processes')" :description="t('ops.procs.subtitle')">
    <template #actions>
      <Button variant="outline" class="h-10 md:h-8" :aria-pressed="paused" @click="paused = !paused">
        <Play v-if="paused" /><Pause v-else />
        {{ paused ? t('ops.common.resumeUpdates') : t('ops.common.pauseUpdates') }}
      </Button>
      <Button v-if="killable.length" variant="destructive" class="h-10 md:h-8" @click="killAll">
        <Ghost /> {{ t('ops.procs.killAllCount', { count: killable.length }, killable.length) }}
      </Button>
    </template>
  </PageHeader>

  <QueryError v-if="q.isError.value && !machines.length" :error="q.error.value" @retry="q.refetch()" />
  <div v-else-if="q.isPending.value" class="flex flex-col gap-3">
    <Skeleton class="h-20 rounded-xl" />
    <Skeleton class="h-96 rounded-xl" />
  </div>
  <EmptyState v-else-if="!online.length" :icon="Cpu" :title="t('ops.procs.noOnline')" :description="t('ops.procs.noOnlineBody')" />
  <div v-else class="flex flex-col gap-4">
    <button
      v-if="ghosts.length"
      type="button"
      class="flex items-start gap-2 rounded-xl border border-warning/40 bg-warning/8 p-3 text-left text-sm text-warning-foreground hover:bg-warning/12 dark:text-warning"
      @click="list.set({ type: 'ghost', page: undefined })"
    >
      <Ghost class="mt-0.5 size-4 shrink-0" />
      <span>{{ t('ops.procs.ghostsFound', { count: ghosts.length }, ghosts.length) }}</span>
    </button>
    <ul class="grid gap-3 sm:grid-cols-2 xl:grid-cols-3" data-testid="proc-machines">
      <li v-for="m in online" :key="m.id">
        <button
          type="button"
          :aria-pressed="f.machine.value === m.id"
          :class="[
            'flex w-full min-w-0 flex-col gap-1.5 rounded-xl bg-card p-3 text-left ring-1 ring-foreground/10 transition-colors hover:bg-accent/25',
            f.machine.value === m.id && 'ring-2 ring-primary/50',
          ]"
          @click="f.machine.value = f.machine.value === m.id ? '' : m.id"
        >
          <span class="flex flex-wrap items-center gap-1.5">
            <Badge v-for="r in m.roles" :key="r" variant="secondary">{{ t(`ops.procs.machineRoles.${r}`) }}</Badge>
            <span class="truncate text-sm font-semibold">{{ machineLabel(m) }}</span>
          </span>
          <span class="text-xs text-muted-foreground tabular">
            {{ t('ops.procs.summary', { count: m.processes.length, cpu: fmt.percent(totals(m).cpu / 100, 1), mem: fmt.bytes(m.mem_used || totals(m).mem) }, m.processes.length) }}
          </span>
          <span v-if="!m.full" class="text-xs font-medium text-amber-700 dark:text-amber-400">{{ t('ops.procs.oldNode') }}</span>
        </button>
      </li>
    </ul>

    <DataTable
      v-model:page="list.page.value"
      v-model:per-page="list.perPage.value"
      v-model:sort="list.sort.value"
      v-model:search="list.search.value"
      :columns="columns"
      :rows="rows"
      row-key="key"
      :total="shown.length"
      :loading="q.isFetching.value && !q.data.value"
      :label="t('nav.processes')"
      :search-placeholder="t('ops.procs.search')"
      :per-page-options="[50, 200, 1000, SHOW_ALL]"
      storage-key="processes"
    >
      <template #toolbar>
        <ListFilter
          v-model="f.machine.value"
          :label="t('ops.procs.machine')"
          :options="online.map((m) => ({ value: m.id, label: machineLabel(m) }))"
        />
        <ListFilter
          v-model="f.type.value"
          :label="t('ops.procs.kind')"
          :options="(['bitstream', 'ffmpeg', 'ghost', 'system'] as const).map((k) => ({ value: k, label: t(`ops.procs.types.${k}`) }))"
        />
        <ListFilter v-model="f.user.value" :label="t('ops.procs.user')" :options="users.map((u) => ({ value: u, label: u }))" />
        <ListFilter v-model="f.state.value" :label="t('ops.procs.state')" :options="STATES.map((s) => ({ value: s, label: t(`ops.procs.states.${s}`) }))" />
        <ListFilter v-model="f.cpu.value" :label="t('ops.procs.cpu')" :options="CPU_MIN.map((n) => ({ value: String(n), label: t('ops.procs.cpuAbove', { n }) }))" />
        <ListFilter
          v-model="f.mem.value"
          :label="t('ops.procs.mem')"
          :options="MEM_MIN.map((n) => ({ value: String(n), label: t('ops.procs.memAbove', { size: fmt.bytes(n * 2 ** 20) }) }))"
        />
        <Button v-if="filtered" variant="ghost" class="h-10 md:h-8" @click="clearFilters"><FilterX /> {{ t('ops.procs.clearFilters') }}</Button>
        <Button v-if="shown.length > list.perPage.value" variant="outline" class="h-10 md:h-8" @click="list.perPage.value = SHOW_ALL">
          {{ t('ops.procs.showAll', { count: shown.length }) }}
        </Button>
      </template>
      <template #cell-name="{ row }">
        <span class="flex min-w-0 flex-wrap items-center gap-1.5">
          <span class="truncate font-medium">{{ row.name }}</span>
          <Badge v-if="row.role" variant="default">{{ t(`ops.procs.roles.${row.role}`) }}</Badge>
          <Badge v-if="row.ghost" variant="destructive" :title="t('ops.procs.ghostHint')"><Ghost /> {{ t('ops.procs.ghost') }}</Badge>
          <Button
            v-if="row.ghost && row.killable"
            variant="outline"
            size="sm"
            class="h-8 md:h-6"
            :disabled="killing.has(row.key)"
            :aria-label="t('ops.procs.killFor', { pid: row.pid })"
            @click="killOne(row)"
          >
            <X /> {{ t('ops.procs.kill') }}
          </Button>
          <span v-else-if="row.ghost" class="text-xs text-muted-foreground">{{ t('ops.procs.notKillable') }}</span>
          <RouterLink v-if="row.stream_id" :to="`/streams/${row.stream_id}`" class="text-xs text-primary hover:underline">{{ streamName(row.stream_id) }}</RouterLink>
        </span>
      </template>
      <template #cell-machine="{ row }">
        <template v-if="byId.get(row.machine)">
          <RouterLink v-if="machineLink(byId.get(row.machine)!)" :to="machineLink(byId.get(row.machine)!)!" class="hover:underline">{{ machineLabel(byId.get(row.machine)!) }}</RouterLink>
          <span v-else>{{ machineLabel(byId.get(row.machine)!) }}</span>
        </template>
      </template>
      <template #cell-pid="{ row }"><span class="font-mono text-[13px]">{{ row.pid }}</span></template>
      <template #cell-user="{ row }">{{ row.user || '-' }}</template>
      <template #cell-cpu_pct="{ row }"><span class="tabular">{{ fmt.percent(row.cpu_pct / 100, 1) }}</span></template>
      <template #cell-mem_bytes="{ row }">
        <span class="whitespace-nowrap tabular">{{ fmt.bytes(row.mem_bytes) }}</span>
        <span v-if="row.mem_pct" class="ml-1 whitespace-nowrap text-xs text-muted-foreground tabular">{{ fmt.percent(row.mem_pct / 100, 1) }}</span>
      </template>
      <template #cell-io="{ row }">
        <span v-if="row.read_bps == null" class="cursor-help text-muted-foreground" :title="t('ops.procs.ioHidden')" :aria-label="t('ops.procs.ioHidden')">-</span>
        <span v-else class="whitespace-nowrap text-xs tabular" :title="t('ops.procs.ioUnit', { read: perSec(row.read_bps), write: perSec(row.write_bps ?? 0) })">
          {{ perSec(row.read_bps) }}/s · {{ perSec(row.write_bps ?? 0) }}/s
        </span>
      </template>
      <template #cell-state="{ row }">{{ row.state ? t(`ops.procs.states.${row.state}`) : '-' }}</template>
      <template #cell-started_at="{ row }">
        <span class="whitespace-nowrap tabular" :title="row.started_at ? fmt.dateTime(row.started_at) : undefined">{{ upFor(row.started_at) }}</span>
      </template>
      <template #cell-cmd="{ row }">
        <span class="block max-w-md truncate font-mono text-xs text-muted-foreground" :title="row.cmd">{{ row.cmd || '-' }}</span>
      </template>
      <template #empty>{{ filtered ? t('ops.procs.emptyFiltered') : t('ops.procs.none') }}</template>
    </DataTable>

    <p class="text-xs text-muted-foreground">{{ t('ops.procs.redacted') }}</p>
    <p v-if="offline.length" class="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
      {{ t('ops.procs.offline') }}
      <component :is="machineLink(m) ? RouterLink : 'span'" v-for="m in offline" :key="m.id" :to="machineLink(m)" class="inline-flex items-center gap-1.5 hover:underline">
        {{ machineLabel(m) }} <StatusBadge :status="nodeStatus(m.status)" size="sm" />
      </component>
    </p>
  </div>
</template>
