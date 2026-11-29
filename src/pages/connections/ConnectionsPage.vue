<script setup lang="ts">
import { Ban, Pause, Play, Unplug, Users } from '@lucide/vue'
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/vue-query'
import { refDebounced, useIntervalFn } from '@vueuse/core'
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { RouterLink } from 'vue-router'
import { toast } from 'vue-sonner'
import { connectionsApi, opsNodesApi, securityApi, type List } from '@/api/ops'
import type { Connection } from '@/api/types'
import DataTable from '@/components/common/DataTable.vue'
import type { Column } from '@/components/common/data-table'
import EmptyState from '@/components/common/EmptyState.vue'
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

const list = useListState({ filters: ['node_id', 'proxy_id', 'country_code', 'content_kind'], perPage: 50 })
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

const proxies = computed(() => (nodes.data.value ?? []).filter((n) => n.role === 'proxy'))

const now = ref(Date.now())
useIntervalFn(() => (now.value = Date.now()), 1000)
const since = (iso: string) => fmt.duration((now.value - new Date(iso).getTime()) / 1000)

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
  { key: 'user_agent', label: t('ops.conns.player'), mobile: false, class: 'max-w-56' },
  { key: 'output', label: t('ops.conns.output'), mobile: 'badge' },
  { key: 'started_at', label: t('ops.conns.duration'), sortable: true, mobile: 'meta', align: 'right' },
  { key: 'bitrate_kbps', label: t('ops.conns.bitrate'), mobile: 'meta', align: 'right' },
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

type Filter = 'node_id' | 'proxy_id' | 'country_code' | 'content_kind'
const filterValue = (f: Filter) => list.filters[f].value || 'all'
const setFilter = (f: Filter, v: unknown) => (list.filters[f].value = v === 'all' ? '' : String(v))
const hasFilters = computed(() =>
  Boolean(list.search.value || list.filters.node_id.value || list.filters.proxy_id.value || list.filters.country_code.value || list.filters.content_kind.value),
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
    <template #toolbar>
      <Select v-if="isAdmin" :model-value="filterValue('node_id')" @update:model-value="(v) => setFilter('node_id', v)">
        <SelectTrigger class="h-10 w-40 md:h-8" :aria-label="t('ops.conns.node')"><SelectValue /></SelectTrigger>
        <SelectContent>
          <SelectItem value="all">{{ t('ops.conns.allNodes') }}</SelectItem>
          <SelectItem v-for="n in (nodes.data.value ?? []).filter((x) => x.role !== 'proxy')" :key="n.id" :value="String(n.id)">{{ n.name || n.hostname }}</SelectItem>
        </SelectContent>
      </Select>
      <Select v-if="isAdmin && proxies.length" :model-value="filterValue('proxy_id')" @update:model-value="(v) => setFilter('proxy_id', v)">
        <SelectTrigger class="h-10 w-40 md:h-8" :aria-label="t('ops.conns.proxy')"><SelectValue /></SelectTrigger>
        <SelectContent>
          <SelectItem value="all">{{ t('ops.conns.allProxies') }}</SelectItem>
          <SelectItem v-for="n in proxies" :key="n.id" :value="String(n.id)">{{ n.name || n.hostname }}</SelectItem>
        </SelectContent>
      </Select>
      <Select :model-value="filterValue('content_kind')" @update:model-value="(v) => setFilter('content_kind', v)">
        <SelectTrigger class="h-10 w-36 md:h-8" :aria-label="t('ops.conns.kind')"><SelectValue /></SelectTrigger>
        <SelectContent>
          <SelectItem value="all">{{ t('ops.conns.allKinds') }}</SelectItem>
          <SelectItem v-for="k in ['live', 'radio', 'movie', 'episode']" :key="k" :value="k">{{ t(`ops.conns.kinds.${k}`) }}</SelectItem>
        </SelectContent>
      </Select>
      <Button v-if="list.filters.country_code.value" variant="secondary" class="h-10 md:h-8" :aria-label="t('ops.conns.clearCountry')" @click="list.filters.country_code.value = ''">
        <CountryFlag :code="list.filters.country_code.value" decorative /> {{ fmt.country(list.filters.country_code.value) }} ×
      </Button>
      <label v-if="isAdmin" class="flex min-h-10 items-center gap-2 text-sm text-muted-foreground md:min-h-8">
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
      <span class="block max-w-48 truncate">{{ row.content_name || `#${row.content_id}` }}</span>
      <span class="text-xs text-muted-foreground">{{ t(`ops.conns.kinds.${row.content_kind}`) }}</span>
    </template>
    <template #cell-node_name="{ row }">
      <RouterLink v-if="row.node_id" :to="`/nodes/${row.node_id}`" class="hover:underline">{{ row.node_name ?? row.node_id }}</RouterLink>
      <span v-else class="text-muted-foreground">-</span>
      <RouterLink v-if="row.proxy_id" :to="`/nodes/${row.proxy_id}`" class="block text-xs text-muted-foreground hover:underline">
        {{ t('ops.conns.viaProxy', { name: row.proxy_name ?? row.proxy_id }) }}
      </RouterLink>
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
    <template #cell-user_agent="{ row }">
      <span class="block max-w-56 truncate text-muted-foreground" :title="row.user_agent">{{ row.user_agent || '-' }}</span>
    </template>
    <template #cell-output="{ row }">
      <span class="rounded-md bg-muted px-1.5 py-0.5 font-mono text-[11px] font-medium uppercase">{{ row.output }}</span>
    </template>
    <template #cell-started_at="{ row }">
      <time :datetime="row.started_at" :title="fmt.dateTime(row.started_at)" class="tabular">{{ since(row.started_at) }}</time>
    </template>
    <template #cell-bitrate_kbps="{ row }">
      <span class="tabular">{{ row.bitrate_kbps ? fmt.bitrate(row.bitrate_kbps * 1000) : '-' }}</span>
    </template>

    <template #cell-open_time="{ row }">
      <OpenTime :control-ms="row.control_ms" :node-ms="row.node_first_byte_ms" />
    </template>

    <template #actions="{ row }">
      <div class="flex flex-wrap justify-end gap-1.5">
        <Button v-if="isAdmin && row.ip" variant="ghost" size="sm" :aria-label="t('ops.conns.blockFor', { ip: row.ip })" @click="blockIp(row)">
          <Ban /> <span class="md:sr-only">{{ t('ops.conns.block') }}</span>
        </Button>
        <Button v-if="canKill" variant="destructive" size="sm" :aria-label="t('ops.conns.killFor', { name: row.line.username })" @click="kill.mutate(row)">
          <Unplug /> {{ t('ops.conns.kill') }}
        </Button>
      </div>
    </template>

    <template #empty>
      <EmptyState v-if="!hasFilters" :icon="Users" :title="t('ops.conns.empty')" :description="t('ops.conns.emptyBody')" class="border-0" />
      <span v-else>{{ t('table.empty') }}</span>
    </template>
  </DataTable>
</template>
