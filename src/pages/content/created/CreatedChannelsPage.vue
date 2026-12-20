<script setup lang="ts">
import { CirclePlay, CircleStop, Copy, ListVideo, Pencil, Plus, RotateCw, Sparkles, Trash2 } from '@lucide/vue'
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/vue-query'
import { computed, ref } from 'vue'
import { showWatchers } from '@/composables/useWatchers'
import { useI18n } from 'vue-i18n'
import { RouterLink } from 'vue-router'
import { toast } from 'vue-sonner'
import { createdChannelsApi, streamsApi } from '@/api/content'
import type { CreatedChannel, StreamBulkAction } from '@/api/types'
import DataTable from '@/components/common/DataTable.vue'
import type { Column } from '@/components/common/data-table'
import EmptyState from '@/components/common/EmptyState.vue'
import PageHeader from '@/components/common/PageHeader.vue'
import StatusBadge from '@/components/common/StatusBadge.vue'
import { Button } from '@/components/ui/button'
import { confirm } from '@/composables/useConfirm'
import { useFormat } from '@/composables/useFormat'
import { useAuthStore } from '@/stores/auth'
import FilterSelect from '../shared/FilterSelect.vue'
import DuplicateDialog from '../shared/DuplicateDialog.vue'
import { QK, bulkToast, duplicateMany, healthReason, healthStatus, useCategories, useListState, useNodes } from '../shared/lib'
import { useNodeStats } from '../shared/uptime'

/** Channels made from a looped list of movies and episodes. */
const { t } = useI18n()
const fmt = useFormat()
const auth = useAuthStore()
const qc = useQueryClient()
const { page, perPage, sort, search, filter, params } = useListState(['category_id', 'health', 'node_id'] as const)
const selected = ref<(string | number)[]>([])

const list = useQuery({
  queryKey: computed(() => [QK, 'created', params.value]),
  queryFn: () => createdChannelsApi.list(params.value),
  placeholderData: keepPreviousData,
  refetchInterval: 10_000,
})
const categories = useCategories('live')
const categoryName = (id?: number | null) => categories.data.value?.find((c) => c.id === id)?.name
const nodes = useNodes()
// Same filters as the live channel list (no mode: a 24/7 channel always runs through ffmpeg).
const healthOptions = computed(() => [
  { value: 'live', label: t('content.health.live') },
  { value: 'red', label: t('content.health.red') },
  { value: 'grey', label: t('content.health.grey') },
])
const nodeOptions = computed(() => (nodes.data.value ?? []).map((n) => ({ value: String(n.id), label: n.name || n.hostname })))
const anyFilter = computed(() => Object.values(filter).some((f) => f.value))
const isEmpty = computed(() => list.isSuccess.value && !search.value && !anyFilter.value && list.data.value?.meta.total === 0)

const columns = computed<Column[]>(() => [
  { key: 'name', label: t('content.fields.name'), sortable: true, mobile: 'title', hideable: false },
  { key: 'status', label: t('content.fields.status'), mobile: 'badge', hideable: false, class: 'w-32 min-w-32 whitespace-nowrap' },
  { key: 'items', label: t('content.created.items'), align: 'right', mobile: 'meta' },
  { key: 'total_duration_s', label: t('content.created.length'), align: 'right', mobile: 'meta' },
  { key: 'clients', label: t('content.fields.viewers'), align: 'right', mobile: 'meta' },
])

const bulk = useMutation({
  mutationFn: (v: { ids: number[]; action: StreamBulkAction }) => streamsApi.bulk(v.ids, v.action),
  onSuccess: (r) => {
    bulkToast(r, t)
    selected.value = []
  },
  onSettled: () => qc.invalidateQueries({ queryKey: [QK, 'created'] }),
})
const op = useMutation({
  mutationFn: (v: { c: CreatedChannel; op: 'start' | 'stop' | 'restart' }) => streamsApi[v.op](v.c.id),
  onSuccess: (_r, v) => toast.success(t(`content.streams.toast.${v.op}`, { name: v.c.name })),
  onSettled: () => qc.invalidateQueries({ queryKey: [QK, 'created'] }),
})
async function removeIds(ids: number[], name?: string) {
  const n = ids.length
  if (
    await confirm({
      title: name ? t('content.streams.confirmDeleteOne', { name }) : t('content.streams.confirmDelete', { count: n }, n),
      description: t('content.streams.confirmDeleteBody'),
      confirmText: t('content.actions.delete'),
      destructive: true,
    })
  )
    bulk.mutate({ ids, action: 'delete' })
}
const dupItem = ref<{ id: number; name: string; kind: string } | null>(null)
const dupOpen = ref(false)
function openDup(c: CreatedChannel) {
  dupItem.value = { id: c.id, name: c.name, kind: 'created' }
  dupOpen.value = true
}
async function bulkDuplicate(ids: number[]) {
  await duplicateMany(ids, new Map((list.data.value?.data ?? []).map((c) => [c.id, c.name])), streamsApi.duplicate, t)
  selected.value = []
  void qc.invalidateQueries({ queryKey: [QK, 'created'] })
}
// Time on air, counted like the live list: the clock replaces the word while it plays.
const ns = useNodeStats(computed(() => (list.data.value?.data ?? []).map((c) => c.id)))
const clock = (c: CreatedChannel) => {
  const st = healthStatus(c)
  return st === 'online' || st === 'backup' ? ns.clock(c.id) : undefined
}
const clockTitle = (c: CreatedChannel) => {
  const n = ns.restarts(c.id)
  return [t(`status.${healthStatus(c)}`), `${t('content.fields.uptime')} ${fmt.duration(ns.uptime(c.id))}`, t('content.streams.restarts24h', { n }, n)].join('. ')
}
const running = (c: CreatedChannel) => ['running', 'starting', 'fallback'].includes(c.health.state)
</script>

<template>
  <PageHeader :title="t('content.created.title')" :description="t('content.created.subtitle')">
    <template #actions>
      <Button v-if="auth.can('ai:use')" variant="outline" as-child><RouterLink to="/created-channels/ai"><Sparkles /> {{ t('content.createdAi.cta') }}</RouterLink></Button>
      <Button as-child><RouterLink to="/created-channels/new"><Plus /> {{ t('content.created.add') }}</RouterLink></Button>
    </template>
  </PageHeader>

  <EmptyState v-if="isEmpty" :icon="ListVideo" :title="t('content.created.emptyTitle')" :description="t('content.created.emptyBody')">
    <Button as-child><RouterLink to="/created-channels/new"><Plus /> {{ t('content.created.add') }}</RouterLink></Button>
  </EmptyState>
  <DataTable
    v-else
    v-model:page="page"
    v-model:per-page="perPage"
    v-model:sort="sort"
    v-model:search="search"
    v-model:selected="selected"
    :columns="columns"
    :rows="list.data.value?.data ?? []"
    row-key="id"
    :total="list.data.value?.meta.total ?? 0"
    :loading="list.isPending.value"
    :refreshing="list.isPlaceholderData.value"
    selectable
    storage-key="content-created"
    :label="t('content.created.title')"
    :search-placeholder="t('content.streams.searchPlaceholder')"
  >
    <template #filters>
      <FilterSelect v-model="filter.category_id.value" :label="t('content.fields.category')" :options="(categories.data.value ?? []).map((c) => ({ value: String(c.id), label: c.name }))" />
      <FilterSelect v-model="filter.health.value" :label="t('content.fields.status')" :options="healthOptions" />
      <FilterSelect v-if="nodeOptions.length" v-model="filter.node_id.value" :label="t('content.fields.node')" :options="nodeOptions" />
      <Button v-if="anyFilter" variant="ghost" size="sm" @click="Object.values(filter).forEach((f) => (f.value = ''))">
        {{ t('content.filters.clear') }}
      </Button>
    </template>
    <template #bulk="{ keys }">
      <Button variant="outline" size="sm" @click="bulk.mutate({ ids: keys.map(Number), action: 'start' })"><CirclePlay /> {{ t('content.actions.start') }}</Button>
      <Button variant="outline" size="sm" @click="bulk.mutate({ ids: keys.map(Number), action: 'stop' })"><CircleStop /> {{ t('content.actions.stop') }}</Button>
      <Button variant="outline" size="sm" @click="bulkDuplicate(keys.map(Number))"><Copy /> {{ t('content.actions.duplicate') }}</Button>
      <Button variant="destructive" size="sm" @click="removeIds(keys.map(Number))"><Trash2 /> {{ t('content.actions.delete') }}</Button>
    </template>
    <template #cell-name="{ row }">
      <RouterLink :to="`/created-channels/${row.id}`" class="block min-w-0 rounded-md hover:underline focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none">
        <span class="block truncate font-medium">{{ row.name }}</span>
        <span v-if="categoryName(row.category_id)" class="block truncate text-xs text-muted-foreground">{{ categoryName(row.category_id) }}</span>
      </RouterLink>
    </template>
    <template #cell-status="{ row }">
      <span
        v-if="clock(row)"
        :title="clockTitle(row)"
        class="inline-block w-[5.75rem] rounded-md border border-success/25 bg-success/12 px-1 py-0.5 text-center font-mono text-[11px] font-medium whitespace-nowrap text-success tabular-nums"
      >
        <span aria-hidden="true">{{ clock(row) }}</span>
        <span class="sr-only">{{ clockTitle(row) }}</span>
      </span>
      <StatusBadge v-else :status="healthStatus(row)" :reason="healthReason(row.health)" />
    </template>
    <template #cell-items="{ row }">{{ fmt.number(row.items.length) }}</template>
    <template #cell-total_duration_s="{ row }">{{ fmt.duration(row.total_duration_s) }}</template>
    <template #cell-clients="{ row }">
      <button v-if="row.health.clients" type="button" class="cursor-pointer tabular hover:underline" @click="showWatchers({ kind: 'live', id: row.id, name: row.name })">{{ fmt.number(row.health.clients) }}</button>
      <span v-else class="text-muted-foreground tabular">0</span>
    </template>
    <template #actions="{ row }">
      <Button v-if="running(row)" variant="ghost" size="icon" :aria-label="t('content.streams.stopName', { name: row.name })" @click="op.mutate({ c: row, op: 'stop' })"><CircleStop /></Button>
      <Button v-else variant="ghost" size="icon" :aria-label="t('content.streams.startName', { name: row.name })" @click="op.mutate({ c: row, op: 'start' })"><CirclePlay /></Button>
      <Button variant="ghost" size="icon" :aria-label="t('content.streams.restartName', { name: row.name })" @click="op.mutate({ c: row, op: 'restart' })"><RotateCw /></Button>
      <Button variant="ghost" size="icon" as-child><RouterLink :to="`/created-channels/${row.id}`" :aria-label="t('content.actions.editName', { name: row.name })"><Pencil /></RouterLink></Button>
      <Button variant="ghost" size="icon" :aria-label="t('content.duplicate.title', { name: row.name })" @click="openDup(row)"><Copy /></Button>
      <Button variant="ghost" size="icon" :aria-label="t('content.actions.deleteName', { name: row.name })" @click="removeIds([row.id], row.name)"><Trash2 /></Button>
    </template>
  </DataTable>
  <DuplicateDialog v-model:open="dupOpen" kind="stream" :item="dupItem" />
</template>
