<script setup lang="ts">
import { Ban, Fingerprint, Pause, Play, Unplug, Users, X } from '@lucide/vue'
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/vue-query'
import { refDebounced, useIntervalFn } from '@vueuse/core'
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { RouterLink } from 'vue-router'
import { toast } from 'vue-sonner'
import { connectionsApi, dashboardApi, opsNodesApi, securityApi, type List } from '@/api/ops'
import type { Connection } from '@/api/types'
import DataTable from '@/components/common/DataTable.vue'
import type { Column } from '@/components/common/data-table'
import EmptyState from '@/components/common/EmptyState.vue'
import FingerprintDialog from '@/components/ops/FingerprintDialog.vue'
import PageHeader from '@/components/common/PageHeader.vue'
import QueryError from '@/components/common/QueryError.vue'
import { Button } from '@/components/ui/button'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Switch } from '@/components/ui/switch'
import { confirm } from '@/composables/useConfirm'
import { useFormat } from '@/composables/useFormat'
import OpenTime from '@/components/common/OpenTime.vue'
import { useListState } from '@/composables/useListState'
import { maskIp } from '@/lib/ops'
import CountryFlag from '@/components/common/CountryFlag.vue'
import { useHideIps } from '@/composables/useHideIps'
import { useAuthStore } from '@/stores/auth'
import { ownIpIn } from '@/pages/security/net'

const { t } = useI18n()
const fmt = useFormat()
const auth = useAuthStore()
const qc = useQueryClient()
const isAdmin = computed(() => auth.role === 'admin')
const canKill = computed(() => auth.can('connections:kill'))

const list = useListState({ filters: ['node_id', 'proxy_id', 'country_code', 'content_kind', 'content_id', 'output', 'line_id', 'line_kind', 'state'], perPage: 50 })
const params = refDebounced(list.params, 250)
const paused = ref(false)
const hideIps = useHideIps()
const selected = ref<(string | number)[]>([])

const key = computed(() => ['connections', params.value])
const conns = useQuery({
  queryKey: key,
  queryFn: () => connectionsApi.list(params.value),
  placeholderData: keepPreviousData,
  refetchInterval: () => (paused.value ? false : 5000),
  meta: { silent: true },
})
const rows = computed(() => conns.data.value?.data ?? [])
const total = computed(() => conns.data.value?.meta.total ?? 0)

const nodes = useQuery({
  queryKey: ['nodes', 'all'],
  queryFn: () => opsNodesApi.list({ per_page: 200 }).then((r) => r.data),
  enabled: isAdmin,
  meta: { silent: true },
})

// Countries with viewers now, most viewers first (same data as the map).
const geo = useQuery({ queryKey: ['stats', 'geo'], queryFn: dashboardApi.geo, refetchInterval: 30_000, meta: { silent: true } })
const countries = computed(() => (geo.data.value?.countries ?? []).flatMap((c) => (c.country_code ? [{ code: c.country_code, connections: c.connections ?? 0 }] : [])))
// Fingerprint on the viewer's line (live viewers only: VOD is never re-encoded).
const fp = ref<{ lineId: number; name: string } | null>(null)
const fpOpen = ref(false)
const fingerprint = (c: Connection) => ((fp.value = { lineId: c.line.id, name: c.line.username }), (fpOpen.value = true))
const proxies = computed(() => (nodes.data.value ?? []).filter((n) => n.role === 'proxy'))

const now = ref(Date.now())
useIntervalFn(() => (now.value = Date.now()), 1000)
// Fixed "0h 0m 0s" shape so the badge never changes width while it ticks.
const online = (iso: string) => {
  const s = Math.max(0, Math.floor((now.value - new Date(iso).getTime()) / 1000))
  return `${Math.floor(s / 3600)}h ${Math.floor((s % 3600) / 60)}m ${s % 60}s`
}

// How long one person has been watching: orange from 3 h, purple from 10 h. Lines that feed other panels stay green.
const OPEN = {
  short: 'border-success/25 bg-success/12 text-success',
  long: 'border-orange-500/35 bg-orange-500/12 text-orange-700 dark:text-orange-300',
  veryLong: 'border-purple-500/35 bg-purple-500/12 text-purple-700 dark:text-purple-300',
}
const openClass = (c: Connection) => {
  const h = c.line.resale ? 0 : (now.value - new Date(c.started_at).getTime()) / 3600_000
  return h >= 10 ? OPEN.veryLong : h >= 3 ? OPEN.long : OPEN.short
}

const byOutput = computed(() => {
  const m = { ts: 0, hls: 0, dash: 0 }
  for (const r of rows.value) m[r.output]++
  return m
})
const byNode = computed(() => {
  const m = new Map<string, number>()
  for (const r of rows.value) m.set(r.node_name ?? '-', (m.get(r.node_name ?? '-') ?? 0) + 1)
  return [...m.entries()].sort((a, b) => b[1] - a[1]).slice(0, 4)
})

const columns = computed<Column[]>(() => [
  { key: 'line', label: t('ops.conns.line'), mobile: 'title', hideable: false },
  { key: 'content_name', label: t('ops.conns.watching'), mobile: 'meta' },
  ...(isAdmin.value ? [{ key: 'node_name', label: t('ops.conns.node'), mobile: 'meta' as const }] : []),
  { key: 'ip', label: t('ops.conns.ip'), mobile: 'meta' },
  { key: 'started_at', label: t('ops.conns.duration'), sortable: true, mobile: 'meta', align: 'right' },
  { key: 'open_time', label: t('ops.conns.openTime'), mobile: false, align: 'right' },
])

function removeRows(ids: string[]) {
  qc.setQueryData<List<Connection>>(key.value, (old) =>
    old ? { ...old, data: old.data.filter((c) => !ids.includes(c.session_id)), meta: { ...old.meta, total: Math.max(0, old.meta.total - ids.length) } } : old,
  )
}

const kill = useMutation({
  mutationFn: (c: Connection) => connectionsApi.kill(c.session_id),
  onMutate: (c) => removeRows([c.session_id]),
  onSuccess: () => toast.success(t('ops.conns.killed')),
  onSettled: () => qc.invalidateQueries({ queryKey: ['connections'] }),
})

async function killSelected(clear: () => void) {
  const ids = selected.value.map(String)
  const ok = await confirm({
    title: t('ops.conns.killManyTitle', { count: ids.length }, ids.length),
    description: t('ops.conns.killManyBody'),
    confirmText: t('ops.conns.killMany', { count: ids.length }, ids.length),
    destructive: true,
  })
  if (!ok) return
  removeRows(ids)
  try {
    const r = await connectionsApi.killMany({ session_ids: ids })
    toast.success(t('ops.conns.killedMany', { count: r.killed }, r.killed))
    clear()
  } finally {
    void qc.invalidateQueries({ queryKey: ['connections'] })
  }
}

async function blockIp(c: Connection) {
  if (!c.ip) return
  const mine = await ownIpIn(c.ip)
  const ok = await confirm({
    title: t('ops.conns.blockTitle', { ip: c.ip }),
    description: mine ? t('ops.security.ownIpBody', { ip: mine }) : t('ops.conns.blockBody'),
    confirmText: t('ops.conns.block'),
    destructive: true,
  })
  if (!ok) return
  await securityApi.addIp({ cidr: c.ip, reason: t('ops.conns.blockReason', { line: c.line.username }) })
  toast.success(t('ops.conns.blocked', { ip: c.ip }))
}

type Filter = 'node_id' | 'proxy_id' | 'country_code' | 'content_kind' | 'output' | 'line_kind' | 'state'
const filterValue = (f: Filter) => list.filters[f].value || 'all'
const setFilter = (f: Filter, v: unknown) => (list.filters[f].value = v === 'all' ? '' : String(v))
// Set by the "watching" links of the content lists; the name comes from the rows.
const contentName = computed(() => rows.value.find((r) => String(r.content_id) === list.filters.content_id.value)?.content_name || `#${list.filters.content_id.value}`)
const clearContent = () => list.set({ content_id: undefined, content_kind: undefined, page: undefined })
const hasFilters = computed(() =>
  Boolean(list.search.value || list.filters.node_id.value || list.filters.proxy_id.value || list.filters.country_code.value || list.filters.content_kind.value || list.filters.content_id.value || list.filters.output.value || list.filters.line_kind.value || list.filters.state.value),
)
</script>

<template>
  <PageHeader :title="t(auth.role === 'reseller' ? 'navReseller.connections' : 'nav.connections')" :description="t('ops.conns.subtitle')">
    <template #actions>
      <Button variant="outline" class="h-10 md:h-8" :aria-pressed="paused" @click="paused = !paused">
        <Play v-if="paused" /><Pause v-else />
        {{ paused ? t('ops.common.resumeUpdates') : t('ops.common.pauseUpdates') }}
      </Button>
    </template>
  </PageHeader>

  <!-- Summary -->
  <!-- Sticks under the topbar (h-14) so the totals stay visible while scrolling. -->
  <section
    :aria-label="t('ops.conns.summary')"
    class="sticky top-(--sticky-top,3.5rem) z-10 -mx-4 mb-4 flex flex-wrap items-center gap-2 bg-background/85 px-4 py-2 text-sm backdrop-blur-md supports-[backdrop-filter]:bg-background/70 md:-mx-6 md:px-6 lg:-mx-8 lg:px-8"
  >
    <span class="inline-flex items-center gap-1.5 rounded-lg border bg-card px-3 py-1.5 font-medium">
      <Users class="size-4 text-muted-foreground" aria-hidden="true" />
      <span class="tabular">{{ t('ops.conns.total', { count: fmt.number(total) }, total) }}</span>
    </span>
    <span class="rounded-lg border bg-card px-3 py-1.5 tabular text-muted-foreground">TS {{ fmt.number(byOutput.ts) }} · HLS {{ fmt.number(byOutput.hls) }}<template v-if="byOutput.dash"> · DASH {{ fmt.number(byOutput.dash) }}</template></span>
    <span v-for="[name, n] in byNode" v-show="isAdmin" :key="name" class="rounded-lg border bg-card px-3 py-1.5 tabular text-muted-foreground">{{ name }} {{ fmt.number(n) }}</span>
    <span v-if="paused" class="text-xs font-medium text-warning-foreground dark:text-warning" role="status">{{ t('ops.conns.paused') }}</span>
  </section>

  <QueryError v-if="conns.isError.value && !conns.data.value" :error="conns.error.value" @retry="conns.refetch()" />
  <DataTable
    v-else
    v-model:page="list.page.value"
    v-model:per-page="list.perPage.value"
    v-model:sort="list.sort.value"
    v-model:search="list.search.value"
    v-model:selected="selected"
    :columns="columns"
    :rows="rows"
    row-key="session_id"
    :total="total"
    :loading="conns.isPending.value"
    :refreshing="conns.isPlaceholderData.value"
    :selectable="canKill"
    storage-key="connections"
    :label="t('nav.connections')"
    :search-placeholder="t('ops.conns.searchPlaceholder')"
  >
    <template #filters>
      <Button v-if="list.filters.content_id.value" variant="outline" class="h-10 max-w-56 md:h-8" :aria-label="t('ops.conns.clearContent')" :title="t('ops.conns.clearContent')" @click="clearContent">
        <span class="truncate">{{ contentName }}</span><X />
      </Button>
      <Select v-if="isAdmin" :model-value="filterValue('node_id')" @update:model-value="(v) => setFilter('node_id', v)">
        <SelectTrigger class="h-10 w-full sm:w-40 md:h-8" :aria-label="t('ops.conns.node')"><SelectValue /></SelectTrigger>
        <SelectContent>
          <SelectItem value="all">{{ t('ops.conns.allNodes') }}</SelectItem>
          <SelectItem v-for="n in (nodes.data.value ?? []).filter((x) => x.role !== 'proxy')" :key="n.id" :value="String(n.id)">{{ n.name || n.hostname }}</SelectItem>
        </SelectContent>
      </Select>
      <Select v-if="isAdmin && proxies.length" :model-value="filterValue('proxy_id')" @update:model-value="(v) => setFilter('proxy_id', v)">
        <SelectTrigger class="h-10 w-full sm:w-40 md:h-8" :aria-label="t('ops.conns.proxy')"><SelectValue /></SelectTrigger>
        <SelectContent>
          <SelectItem value="all">{{ t('ops.conns.allProxies') }}</SelectItem>
          <SelectItem v-for="n in proxies" :key="n.id" :value="String(n.id)">{{ n.name || n.hostname }}</SelectItem>
        </SelectContent>
      </Select>
      <Select v-if="countries.length || list.filters.country_code.value" :model-value="filterValue('country_code')" @update:model-value="(v) => setFilter('country_code', v)">
        <SelectTrigger class="h-10 w-full sm:w-44 md:h-8" :aria-label="t('ops.conns.country')"><SelectValue /></SelectTrigger>
        <SelectContent>
          <SelectItem value="all">{{ t('ops.conns.allCountries') }}</SelectItem>
          <SelectItem v-if="list.filters.country_code.value && !countries.some((c) => c.code === list.filters.country_code.value)" :value="list.filters.country_code.value">
            <CountryFlag :code="list.filters.country_code.value" decorative /> {{ fmt.country(list.filters.country_code.value) }}
          </SelectItem>
          <SelectItem v-for="c in countries" :key="c.code" :value="c.code">
            <CountryFlag :code="c.code" decorative /> {{ fmt.country(c.code) }} <span class="text-muted-foreground tabular">{{ c.connections }}</span>
          </SelectItem>
        </SelectContent>
      </Select>
      <Select :model-value="filterValue('content_kind')" @update:model-value="(v) => setFilter('content_kind', v)">
        <SelectTrigger class="h-10 w-full sm:w-36 md:h-8" :aria-label="t('ops.conns.kind')"><SelectValue /></SelectTrigger>
        <SelectContent>
          <SelectItem value="all">{{ t('ops.conns.allKinds') }}</SelectItem>
          <SelectItem v-for="k in ['live', 'radio', 'movie', 'episode']" :key="k" :value="k">{{ t(`ops.conns.kinds.${k}`) }}</SelectItem>
        </SelectContent>
      </Select>
      <Select :model-value="filterValue('output')" @update:model-value="(v) => setFilter('output', v)">
        <SelectTrigger class="h-10 w-full sm:w-40 md:h-8" :aria-label="t('ops.conns.output')"><SelectValue /></SelectTrigger>
        <SelectContent>
          <SelectItem value="all">{{ t('ops.conns.allOutputs') }}</SelectItem>
          <SelectItem v-for="k in ['ts', 'hls', 'dash']" :key="k" :value="k">{{ k.toUpperCase() }}</SelectItem>
        </SelectContent>
      </Select>
      <Select :model-value="filterValue('line_kind')" @update:model-value="(v) => setFilter('line_kind', v)">
        <SelectTrigger class="h-10 w-full sm:w-40 md:h-8" :aria-label="t('ops.conns.lineKind')"><SelectValue /></SelectTrigger>
        <SelectContent>
          <SelectItem value="all">{{ t('ops.conns.allLineKinds') }}</SelectItem>
          <SelectItem v-for="k in ['restreamer', 'client']" :key="k" :value="k">{{ t(`ops.conns.lineKinds.${k}`) }}</SelectItem>
        </SelectContent>
      </Select>
      <Select :model-value="filterValue('state')" @update:model-value="(v) => setFilter('state', v)">
        <SelectTrigger class="h-10 w-full sm:w-40 md:h-8" :aria-label="t('ops.conns.stateFilter')"><SelectValue /></SelectTrigger>
        <SelectContent>
          <SelectItem value="all">{{ t('ops.conns.allStates') }}</SelectItem>
          <SelectItem v-for="k in ['active', 'pending']" :key="k" :value="k">{{ t(`ops.conns.states.${k}`) }}</SelectItem>
        </SelectContent>
      </Select>
      <label v-if="isAdmin" class="flex min-h-10 items-center gap-2 text-sm text-muted-foreground sm:ml-auto md:min-h-8">
        <Switch v-model="hideIps" /> {{ t('ops.conns.hideIps') }}
      </label>
    </template>

    <template #bulk="{ clear }">
      <Button variant="destructive" size="sm" @click="killSelected(clear)"><Unplug /> {{ t('ops.conns.killMany', { count: selected.length }, selected.length) }}</Button>
    </template>

    <template #cell-line="{ row }">
      <RouterLink :to="`/lines/${row.line.id}`" class="font-medium hover:underline">{{ row.line.username }}</RouterLink>
    </template>
    <template #cell-content_name="{ row }">
      <span class="block max-w-56 truncate" :title="row.content_name ?? undefined">{{ row.content_name || `#${row.content_id}` }}</span>
      <span class="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
        {{ t(`ops.conns.kinds.${row.content_kind}`) }}
        <span class="rounded bg-muted px-1 font-mono text-[10px] font-medium uppercase">{{ row.output }}</span>
      </span>
    </template>
    <template #cell-node_name="{ row }">
      <RouterLink v-if="row.node_id" :to="`/nodes/${row.node_id}`" class="hover:underline">{{ row.node_name ?? row.node_id }}</RouterLink>
      <span v-else class="text-muted-foreground">-</span>
      <RouterLink v-if="row.proxy_id" :to="`/nodes/${row.proxy_id}`" class="block text-xs text-muted-foreground hover:underline">
        {{ t('ops.conns.viaProxy', { name: row.proxy_name ?? row.proxy_id }) }}
      </RouterLink>
      <span v-if="row.host" class="block max-w-44 truncate font-mono text-xs text-muted-foreground" :title="`${t('ops.conns.domain')}: ${row.host}`">{{ row.host }}</span>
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
      <span v-if="row.user_agent" class="block max-w-56 truncate text-xs text-muted-foreground" :title="`${t('ops.conns.player')}: ${row.user_agent}`">{{ row.user_agent }}</span>
    </template>
    <template #cell-started_at="{ row }">
      <time
        :datetime="row.started_at"
        :title="fmt.dateTime(row.started_at)"
        class="inline-block w-[5.75rem] rounded-md border px-1 py-0.5 text-center font-mono text-[11px] font-medium whitespace-nowrap tabular-nums"
        :class="openClass(row)"
      >{{ online(row.started_at) }}</time>
      <span v-if="row.bitrate_kbps" class="tabular mt-0.5 block text-xs text-muted-foreground" :title="t('ops.conns.bitrate')">{{ fmt.bitrate(row.bitrate_kbps * 1000) }}</span>
    </template>

    <template #cell-open_time="{ row }">
      <OpenTime :control-ms="row.control_ms" :node-ms="row.node_first_byte_ms" />
    </template>

    <template #actions="{ row }">
      <div class="flex justify-end gap-1">
        <Button
          v-if="isAdmin && (row.content_kind === 'live' || row.content_kind === 'radio')"
          variant="ghost"
          size="icon-sm"
          :title="t('ops.fingerprint.action')"
          :aria-label="t('ops.fingerprint.title', { name: row.line.username })"
          @click="fingerprint(row)"
        >
          <Fingerprint />
        </Button>
        <Button v-if="isAdmin && row.ip" variant="ghost" size="icon-sm" :title="t('ops.conns.block')" :aria-label="t('ops.conns.blockFor', { ip: row.ip })" @click="blockIp(row)">
          <Ban />
        </Button>
        <Button v-if="canKill" variant="ghost" size="icon-sm" class="text-destructive hover:bg-destructive/10 hover:text-destructive" :title="t('ops.conns.kill')" :aria-label="t('ops.conns.killFor', { name: row.line.username })" @click="kill.mutate(row)">
          <Unplug />
        </Button>
      </div>
    </template>

    <template #empty>
      <EmptyState v-if="!hasFilters" :icon="Users" :title="t('ops.conns.empty')" :description="t('ops.conns.emptyBody')" class="border-0" />
      <span v-else>{{ t('table.empty') }}</span>
    </template>
  </DataTable>
  <FingerprintDialog v-model:open="fpOpen" :target="fp" />
</template>
