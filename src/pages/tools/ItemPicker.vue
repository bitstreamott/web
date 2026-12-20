<script setup lang="ts">
import { ListChecks } from '@lucide/vue'
import { keepPreviousData, useQuery } from '@tanstack/vue-query'
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { toast } from 'vue-sonner'
import { categoriesApi, nodesApi } from '@/api/content'
import { toastError } from '@/api/errors'
import { toolsApi, type ToolsFilter } from '@/api/tools'
import type { CategoryKind, ToolsItem, ToolsItemType } from '@/api/types'
import DataTable from '@/components/common/DataTable.vue'
import type { Column } from '@/components/common/data-table'
import QueryError from '@/components/common/QueryError.vue'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import FilterSelect from '@/pages/content/shared/FilterSelect.vue'
import { useNodeStats } from '@/pages/content/shared/uptime'

/**
 * The filterable, searchable list of the mass tools (GET /tools/items). Selection is a list of
 * ids that survives paging; "Select all matching" fills it from GET /tools/match.
 * Slot "bulk" { keys, clear } shows while something is selected.
 */
const props = defineProps<{ type: ToolsItemType }>()
const selected = defineModel<number[]>('selected', { default: () => [] })
const { t } = useI18n()

const page = ref(1)
const perPage = ref(50)
const sort = ref('')
const search = ref('')
const category = ref('')
const node = ref('')
const enabled = ref('')
watch(
  () => props.type,
  () => {
    page.value = 1
    search.value = category.value = node.value = enabled.value = ''
    selected.value = []
  },
)
watch([search, category, node, enabled], () => (page.value = 1))

const stream = computed(() => ['live', 'radio', 'created'].includes(props.type))
const catKind = computed<CategoryKind | null>(() =>
  stream.value ? (props.type === 'radio' ? 'radio' : 'live') : props.type === 'movie' || props.type === 'series' ? props.type : null,
)
const hasEnabled = computed(() => !['category', 'bouquet'].includes(props.type))
const hasNode = computed(() => stream.value || props.type === 'movie' || props.type === 'episode')

const cats = useQuery({ queryKey: ['tools', 'cats', catKind], queryFn: () => categoriesApi.all(catKind.value!), enabled: () => catKind.value !== null })
const nodes = useQuery({ queryKey: ['tools', 'nodes'], queryFn: () => nodesApi.all(), enabled: hasNode })
const catOptions = computed(() => (cats.data.value ?? []).map((c) => ({ value: String(c.id), label: c.name })))
const nodeOptions = computed(() => (nodes.data.value ?? []).map((n) => ({ value: String(n.id), label: n.name ?? String(n.id) })))
const enabledOptions = computed(() => [
  { value: 'true', label: t('tools.common.enabled') },
  { value: 'false', label: t('tools.common.disabled') },
])

const filter = computed<ToolsFilter>(() => ({
  q: search.value || undefined,
  category_id: category.value ? Number(category.value) : undefined,
  node_id: node.value ? Number(node.value) : undefined,
  enabled: enabled.value ? enabled.value === 'true' : undefined,
}))

const q = useQuery({
  queryKey: ['tools', 'items', () => props.type, page, perPage, sort, filter],
  queryFn: () => toolsApi.items(props.type, { page: page.value, per_page: perPage.value, sort: sort.value || undefined, ...filter.value }),
  placeholderData: keepPreviousData,
  meta: { silent: true },
})
const rows = computed<ToolsItem[]>(() => q.data.value?.data ?? [])
const total = computed(() => q.data.value?.meta.total ?? 0)

// Live, radio and 24/7: on air or not and viewers, from the same node stats the channel lists poll.
const isStream = computed(() => ['live', 'radio', 'created'].includes(props.type))
const ids = computed(() => (isStream.value ? rows.value.map((r) => r.id) : []))
const live = useNodeStats(ids)
const onAir = (id: number) => live.statsOf(id).some(live.onAir)
const viewers = (id: number) => live.statsOf(id).reduce((n, s) => n + (s.clients ?? 0), 0)

const columns = computed<Column[]>(() => [
  { key: 'name', label: t('tools.common.name'), sortable: true, mobile: 'title', hideable: false },
  { key: 'detail', label: t(`tools.detail.${props.type}`), mobile: 'meta' },
  ...(isStream.value
    ? ([
        { key: 'air', label: t('tools.common.air'), mobile: 'badge' },
        { key: 'viewers', label: t('tools.common.viewers'), align: 'right', class: 'tabular', mobile: 'meta' },
      ] as Column[])
    : []),
  { key: 'enabled', label: t('tools.common.status'), mobile: 'badge' },
  { key: 'id', label: 'ID', sortable: true, align: 'right', mobile: 'meta', class: 'tabular' },
])

const matching = ref(false)
async function selectAll() {
  matching.value = true
  try {
    const r = await toolsApi.match(props.type, filter.value)
    selected.value = r.ids
    toast.success(t('tools.common.selectedAll', { count: r.total }, r.total))
  } catch (e) {
    toastError(e)
  } finally {
    matching.value = false
  }
}

defineExpose({ filter, total, refetch: () => q.refetch() })
</script>

<template>
  <QueryError v-if="q.isError.value" :error="q.error.value" @retry="q.refetch()" />
  <DataTable
    v-else
    v-model:page="page"
    v-model:per-page="perPage"
    v-model:sort="sort"
    v-model:search="search"
    v-model:selected="selected as (string | number)[]"
    :columns="columns"
    :rows="rows"
    row-key="id"
    :total="total"
    :loading="q.isPending.value"
    :refreshing="q.isFetching.value && !q.isPending.value"
    selectable
    :label="t(`tools.types.${type}`)"
    :search-placeholder="t('tools.common.search')"
  >
    <template #toolbar>
      <FilterSelect v-if="catKind" v-model="category" :label="t('tools.common.category')" :options="catOptions" />
      <FilterSelect v-if="hasNode" v-model="node" :label="t('tools.common.node')" :options="nodeOptions" />
      <FilterSelect v-if="hasEnabled" v-model="enabled" :label="t('tools.common.status')" :options="enabledOptions" />
      <Button variant="outline" size="sm" :disabled="matching || total === 0" @click="selectAll">
        <ListChecks /> {{ t('tools.common.selectAllMatching', { count: total }, total) }}
      </Button>
    </template>
    <template #cell-air="{ row }">
      <span class="inline-flex items-center gap-1.5 text-sm">
        <span :class="['size-2 rounded-full', onAir(row.id as number) ? 'bg-emerald-500' : 'bg-muted-foreground/40']" aria-hidden="true" />
        {{ onAir(row.id as number) ? t('content.health.live') : t('tools.common.offAir') }}
      </span>
    </template>
    <template #cell-viewers="{ row }">{{ viewers(row.id as number) }}</template>
    <template #cell-detail="{ row }">{{ (row as ToolsItem).detail ?? '' }}</template>
    <template #cell-enabled="{ row }">
      <Badge :variant="(row as ToolsItem).enabled ? 'secondary' : 'outline'">
        {{ (row as ToolsItem).enabled ? t('tools.common.enabled') : t('tools.common.disabled') }}
      </Badge>
    </template>
    <template #bulk="slot"><slot name="bulk" v-bind="slot" /></template>
  </DataTable>
</template>
