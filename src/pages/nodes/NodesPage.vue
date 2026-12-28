<script setup lang="ts">
import { useAuthStore } from '@/stores/auth'
import { LoaderCircle, Network, Plus, Server, TriangleAlert } from '@lucide/vue'
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/vue-query'
import { refDebounced } from '@vueuse/core'
import { computed, reactive, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { RouterLink } from 'vue-router'
import { toast } from 'vue-sonner'
import { opsNodesApi, settingsApi } from '@/api/ops'
import type { Node, Settings } from '@/api/types'
import DataTable from '@/components/common/DataTable.vue'
import type { Column } from '@/components/common/data-table'
import EmptyState from '@/components/common/EmptyState.vue'
import Meter from '@/components/common/Meter.vue'
import PageHeader from '@/components/common/PageHeader.vue'
import QueryError from '@/components/common/QueryError.vue'
import Sparkline from '@/components/common/Sparkline.vue'
import StatusBadge from '@/components/common/StatusBadge.vue'
import { Button } from '@/components/ui/button'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { useFormat } from '@/composables/useFormat'
import { useListState } from '@/composables/useListState'
import AddNodeDialog from './AddNodeDialog.vue'
import { nodeStatus } from './nodeStatus'

const { t } = useI18n()
const auth = useAuthStore()
const fmt = useFormat()
const list = useListState({ filters: ['status'], perPage: 50 })
const params = refDebounced(list.params, 250)
const adding = ref(false)
const addingProxy = ref(false)

// Servers still being added: the dialog can be closed and opened again.
const setups = useQuery({ queryKey: ['node-setups'], queryFn: opsNodesApi.setups, refetchInterval: 10_000, meta: { silent: true } })
const following = ref<number | null>(null)
const showSetup = computed({ get: () => following.value !== null, set: (v) => (following.value = v ? following.value : null) })

const nodes = useQuery({
  queryKey: computed(() => ['nodes', params.value]),
  queryFn: () => opsNodesApi.list(params.value),
  placeholderData: keepPreviousData,
  refetchInterval: 10_000,
  meta: { silent: true },
})
const rows = computed(() => nodes.data.value?.data ?? [])

// ponytail: sparklines come from the last 30 polls kept in memory (5 minutes). Use /nodes/{id}/stats if longer history is needed here.
const history = reactive(new Map<number, { cpu: number[]; mem: number[]; tx: number[] }>())
watch(
  () => nodes.dataUpdatedAt.value,
  () => {
    for (const n of rows.value) {
      const h = history.get(n.id) ?? { cpu: [], mem: [], tx: [] }
      h.cpu = [...h.cpu, n.live?.cpu_pct ?? 0].slice(-30)
      h.mem = [...h.mem, n.live?.mem_pct ?? 0].slice(-30)
      h.tx = [...h.tx, n.live?.tx_mbps ?? 0].slice(-30)
      history.set(n.id, h)
    }
  },
  { immediate: true },
)

const columns = computed<Column[]>(() => [
  { key: 'name', label: t('ops.nodes.name'), sortable: true, mobile: 'title', hideable: false },
  { key: 'status', label: t('ops.nodes.status'), mobile: 'badge', class: 'whitespace-nowrap' },
  { key: 'cpu', label: t('dashboard.nodes.cpu'), mobile: 'meta' },
  { key: 'mem', label: t('dashboard.nodes.ram'), mobile: 'meta' },
  { key: 'network', label: t('ops.nodes.network'), mobile: 'meta', class: 'whitespace-nowrap' },
  { key: 'clients', label: t('dashboard.nodes.clients'), align: 'right', mobile: 'meta' },
  { key: 'streams', label: t('ops.nodes.streams'), align: 'right', mobile: 'meta' },
  { key: 'agent_version', label: t('ops.nodes.version'), mobile: false, class: 'whitespace-nowrap' },
])

const label = (n: Node) => n.name || n.hostname
const nameOf = (id: number) => {
  const n = rows.value.find((x) => x.id === id)
  return n ? label(n) : `#${id}`
}
// A node that just joined is online before its first stats report (live is null).
const isUp = (n: Node) => n.status === 'online' && n.live != null
const statusValue = computed(() => list.filters.status.value || 'all')

// How the panel spreads viewers over servers (settings.streaming.balance_by).
type BalanceBy = Settings['streaming']['balance_by']
const qc = useQueryClient()
const settings = useQuery({ queryKey: ['settings'], queryFn: settingsApi.all, meta: { silent: true } })
const balanceBy = computed(() => settings.data.value?.streaming.balance_by ?? 'connections')
const setBalance = useMutation({
  mutationFn: (v: BalanceBy) => settingsApi.update('streaming', { balance_by: v }),
  onSuccess: () => {
    toast.success(t('ops.nodes.balance.saved'))
    void qc.invalidateQueries({ queryKey: ['settings'] })
  },
})
</script>

<template>
  <PageHeader :title="t('nav.nodes')" :description="t('ops.nodes.subtitle')">
    <template #actions>
      <Button v-if="auth.can('nodes:write')" variant="outline" class="h-10 md:h-8" @click="addingProxy = true"><Network /> {{ t('ops.nodes.proxy.add') }}</Button>
      <Button v-if="auth.can('nodes:write')" class="h-10 md:h-8" @click="adding = true"><Plus /> {{ t('ops.nodes.add') }}</Button>
    </template>
  </PageHeader>

  <div v-if="settings.data.value" class="mb-4 flex flex-col gap-2 rounded-xl border bg-card p-3 sm:flex-row sm:items-center">
    <label for="balance-by" class="text-sm font-medium whitespace-nowrap sm:mr-2 sm:shrink-0">{{ t('ops.nodes.balance.label') }}</label>
    <Select :model-value="balanceBy" :disabled="setBalance.isPending.value" @update:model-value="(v) => setBalance.mutate(v as BalanceBy)">
      <SelectTrigger id="balance-by" class="h-10 w-full sm:w-64 md:h-8"><SelectValue /></SelectTrigger>
      <SelectContent>
        <SelectItem v-for="b in ['connections', 'max_clients', 'bandwidth', 'guaranteed_bandwidth']" :key="b" :value="b">{{ t(`ops.nodes.balance.${b}`) }}</SelectItem>
      </SelectContent>
    </Select>
    <p class="text-[13px] text-muted-foreground">{{ t(`ops.nodes.balance.${balanceBy}Hint`) }} {{ t('ops.nodes.balance.first') }}</p>
  </div>

  <ul v-if="auth.can('nodes:write') && setups.data.value?.length" class="mb-4 space-y-2">
    <li v-for="s in setups.data.value" :key="s.id" class="flex flex-wrap items-center gap-3 rounded-xl border bg-card px-3 py-2.5 text-sm">
      <TriangleAlert v-if="s.failed" class="size-4 shrink-0 text-destructive" aria-hidden="true" />
      <LoaderCircle v-else class="size-4 shrink-0 animate-spin" aria-hidden="true" />
      <p class="min-w-0 flex-1"><span class="font-medium">{{ s.name }}</span>: {{ t(s.failed ? 'ops.nodes.setup.stopped' : 'ops.nodes.setup.running', { step: t(`ops.nodes.setup.steps.${s.step}`) }) }}</p>
      <Button variant="outline" class="h-10 md:h-8" @click="following = s.id">{{ t('ops.nodes.setup.follow') }}</Button>
    </li>
  </ul>

  <QueryError v-if="nodes.isError.value && !nodes.data.value" :error="nodes.error.value" @retry="nodes.refetch()" />
  <DataTable
    v-else
    v-model:page="list.page.value"
    v-model:per-page="list.perPage.value"
    v-model:sort="list.sort.value"
    v-model:search="list.search.value"
    :columns="columns"
    :rows="rows"
    row-key="id"
    :total="nodes.data.value?.meta.total ?? 0"
    :loading="nodes.isPending.value"
    :refreshing="nodes.isPlaceholderData.value"
    storage-key="nodes"
    :label="t('nav.nodes')"
  >
    <template #toolbar>
      <Select :model-value="statusValue" @update:model-value="(v) => (list.filters.status.value = v === 'all' ? '' : String(v))">
        <SelectTrigger class="h-10 w-40 md:h-8" :aria-label="t('ops.nodes.status')"><SelectValue /></SelectTrigger>
        <SelectContent>
          <SelectItem value="all">{{ t('ops.common.all') }}</SelectItem>
          <SelectItem v-for="s in ['online', 'offline', 'pending', 'maintenance', 'disabled']" :key="s" :value="s">{{ t(`ops.nodes.states.${s}`) }}</SelectItem>
        </SelectContent>
      </Select>
    </template>

    <template #cell-name="{ row }">
      <RouterLink :to="`/nodes/${row.id}`" class="flex flex-col hover:underline">
        <span class="flex flex-wrap items-center gap-1.5 font-medium">
          {{ label(row) }}
          <span v-if="row.role === 'proxy'" class="rounded bg-muted px-1.5 text-[11px] font-medium text-muted-foreground">{{ t('ops.nodes.proxy.badge') }}</span>
          <span v-if="row.require_proxy" class="rounded bg-muted px-1.5 text-[11px] font-medium text-muted-foreground">{{ t('ops.nodes.proxy.requires') }}</span>
        </span>
        <span class="text-xs font-normal whitespace-nowrap text-muted-foreground">{{ row.public_host || row.hostname }}</span>
        <span v-if="row.role === 'proxy' && row.proxy_backends?.length" :title="row.proxy_backends.map(nameOf).join(', ')" class="block max-w-56 truncate text-xs font-normal text-muted-foreground">
          {{ t('ops.nodes.proxy.fronts', { names: row.proxy_backends.map(nameOf).join(', ') }) }}
        </span>
        <span v-else-if="row.proxies?.length" :title="row.proxies.map(nameOf).join(', ')" class="block max-w-56 truncate text-xs font-normal text-muted-foreground">
          {{ t('ops.nodes.proxy.via', { names: row.proxies.map(nameOf).join(', ') }) }}
        </span>
      </RouterLink>
    </template>
    <template #cell-status="{ row }">
      <StatusBadge :status="nodeStatus(row.status)" :reason="row.status === 'maintenance' ? t('ops.nodes.states.maintenance') : undefined" size="sm" />
      <span class="mt-0.5 hidden text-xs text-muted-foreground md:block">
        <time v-if="row.last_seen_at" :datetime="row.last_seen_at" :title="`${t('ops.nodes.lastSeen')}: ${fmt.dateTime(row.last_seen_at)}`">{{ fmt.relative(row.last_seen_at) }}</time>
        <template v-else>{{ t('ops.common.never') }}</template>
      </span>
    </template>
    <template #cell-cpu="{ row }">
      <div v-if="isUp(row)" class="flex items-center gap-2">
        <Meter :value="(row.live?.cpu_pct ?? 0) / 100" :label="t('dashboard.nodes.cpuOf', { name: label(row) })" />
        <Sparkline :data="history.get(row.id)?.cpu ?? []" class="hidden !w-14 2xl:block" />
      </div>
      <span v-else class="text-muted-foreground">-</span>
    </template>
    <template #cell-mem="{ row }">
      <div v-if="isUp(row)" class="flex items-center gap-2">
        <Meter :value="(row.live?.mem_pct ?? 0) / 100" :label="t('dashboard.nodes.ramOf', { name: label(row) })" />
        <Sparkline :data="history.get(row.id)?.mem ?? []" class="hidden !w-14 2xl:block" />
      </div>
      <span v-else class="text-muted-foreground">-</span>
    </template>
    <template #cell-network="{ row }">
      <div v-if="isUp(row)" class="flex items-center gap-2">
        <span class="flex gap-x-2 text-xs whitespace-nowrap tabular md:flex-col">
          <span><span class="sr-only">{{ t('ops.nodes.out') }}</span>↑ {{ fmt.bitrate((row.live?.tx_mbps ?? 0) * 1e6) }}</span>
          <span class="text-muted-foreground"><span class="sr-only">{{ t('ops.nodes.in') }}</span>↓ {{ fmt.bitrate((row.live?.rx_mbps ?? 0) * 1e6) }}</span>
        </span>
        <Sparkline :data="history.get(row.id)?.tx ?? []" class="hidden !w-14 2xl:block" />
      </div>
      <span v-else class="text-muted-foreground">-</span>
    </template>
    <template #cell-clients="{ row }">{{ fmt.number(row.live?.clients ?? 0) }}</template>
    <template #cell-streams="{ row }">
      {{ fmt.number(row.live?.streams_running ?? 0) }}
    </template>
    <template #cell-agent_version="{ row }">
      <span class="block max-w-28 truncate font-mono min-[1400px]:max-w-52 text-xs text-muted-foreground" :title="row.agent_version || undefined">{{ row.agent_version || '-' }}</span>
      <RouterLink v-if="row.update" :to="`/nodes/${row.id}`" class="text-xs font-medium text-primary underline-offset-4 hover:underline">
        {{ t(row.update.state === 'ready' ? 'rollout.badgeReady' : 'rollout.badge') }}
      </RouterLink>
    </template>

    <template #empty>
      <EmptyState v-if="!list.search.value && !list.filters.status.value" :icon="Server" :title="t('ops.nodes.empty')" :description="t('ops.nodes.emptyBody')" class="border-0">
        <Button @click="adding = true"><Plus /> {{ t('ops.nodes.add') }}</Button>
      </EmptyState>
      <span v-else>{{ t('table.empty') }}</span>
    </template>
  </DataTable>

  <AddNodeDialog v-model:open="adding" />
  <AddNodeDialog v-model:open="addingProxy" role="proxy" />
  <AddNodeDialog v-model:open="showSetup" :setup="following" />
</template>
