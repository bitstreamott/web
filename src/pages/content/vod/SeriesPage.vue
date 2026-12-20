<script setup lang="ts">
import { Clapperboard, Copy, Pencil, Plus, Trash2, Upload } from '@lucide/vue'
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/vue-query'
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { RouterLink } from 'vue-router'
import { toast } from 'vue-sonner'
import { seriesApi } from '@/api/content'
import type { Series } from '@/api/types'
import DataTable from '@/components/common/DataTable.vue'
import ViewersCount from '../shared/ViewersCount.vue'
import type { Column } from '@/components/common/data-table'
import EmptyState from '@/components/common/EmptyState.vue'
import PageHeader from '@/components/common/PageHeader.vue'
import TmdbReview from './TmdbReview.vue'
import StatusBadge from '@/components/common/StatusBadge.vue'
import { Button } from '@/components/ui/button'
import { confirm } from '@/composables/useConfirm'
import { useFormat } from '@/composables/useFormat'
import DuplicateDialog from '../shared/DuplicateDialog.vue'
import FilterSelect from '../shared/FilterSelect.vue'
import { QK, useCategories, useListState, useNodeNames } from '../shared/lib'
import VodBadges from './VodBadges.vue'

const { t } = useI18n()
const fmt = useFormat()
const qc = useQueryClient()
const { page, perPage, sort, search, filter, params } = useListState(['category_id'] as const, { sort: '-updated_at' })
const list = useQuery({ queryKey: computed(() => [QK, 'series', params.value]), queryFn: () => seriesApi.list(params.value), placeholderData: keepPreviousData })
const categories = useCategories('series')
const categoryName = (id?: number | null) => categories.data.value?.find((c) => c.id === id)?.name
const serverNames = useNodeNames()
const isEmpty = computed(() => list.isSuccess.value && !search.value && !filter.category_id.value && list.data.value?.meta.total === 0)

const columns = computed<Column[]>(() => [
  { key: 'id', label: 'ID', sortable: true, mobile: false },
  { key: 'name', label: t('content.fields.name'), sortable: true, mobile: 'title', hideable: false },
  { key: 'node_ids', label: t('content.vod.servers'), mobile: false },
  { key: 'viewers', label: t('content.vod.watching'), align: 'right', mobile: 'meta' },
  { key: 'enabled', label: t('content.fields.status'), mobile: 'badge' },
  { key: 'season_count', label: t('content.series.seasons'), align: 'right', mobile: 'meta' },
  { key: 'episode_count', label: t('content.series.episodes'), align: 'right', mobile: 'meta' },
  { key: 'year', label: t('content.vod.year'), sortable: true, align: 'right', mobile: 'meta' },
  { key: 'badges', label: t('content.vod.badges.label'), mobile: 'meta' },
])

const del = useMutation({
  mutationFn: (s: Series) => seriesApi.remove(s.id),
  onSuccess: (_r, s) => toast.success(t('content.editor.deleted', { name: s.name })),
  onSettled: () => qc.invalidateQueries({ queryKey: [QK, 'series'] }),
})
async function remove(s: Series) {
  if (
    await confirm({
      title: t('content.series.confirmDelete', { name: s.name }),
      description: t('content.series.confirmDeleteBody', { count: s.episode_count }, s.episode_count),
      confirmText: t('content.actions.delete'),
      destructive: true,
    })
  )
    del.mutate(s)
}
const dupItem = ref<Series | null>(null)
const dupOpen = ref(false)
function openDup(s: Series) {
  dupItem.value = s
  dupOpen.value = true
}
</script>

<template>
  <PageHeader :title="t('content.series.title')" :description="t('content.series.subtitle')">
    <template #actions>
      <Button variant="outline" as-child><RouterLink :to="{ path: '/import', query: { kind: 'series' } }"><Upload /> {{ t('content.import.cta') }}</RouterLink></Button>
      <Button as-child><RouterLink to="/series/new"><Plus /> {{ t('content.series.add') }}</RouterLink></Button>
    </template>
  </PageHeader>
  <TmdbReview kind="series" />
  <EmptyState v-if="isEmpty" :icon="Clapperboard" :title="t('content.series.emptyTitle')" :description="t('content.series.emptyBody')">
    <Button as-child><RouterLink to="/series/new"><Plus /> {{ t('content.series.add') }}</RouterLink></Button>
  </EmptyState>
  <DataTable
    v-else
    v-model:page="page"
    v-model:per-page="perPage"
    v-model:sort="sort"
    v-model:search="search"
    :columns="columns"
    :rows="list.data.value?.data ?? []"
    row-key="id"
    :total="list.data.value?.meta.total ?? 0"
    :loading="list.isPending.value"
    :refreshing="list.isPlaceholderData.value"
    storage-key="content-series"
    :label="t('content.series.title')"
  >
    <template #toolbar>
      <FilterSelect v-model="filter.category_id.value" :label="t('content.fields.category')" :options="(categories.data.value ?? []).map((c) => ({ value: String(c.id), label: c.name }))" />
    </template>
    <template #cell-name="{ row }">
      <RouterLink :to="`/series/${row.id}`" class="flex min-w-0 items-center gap-2.5 rounded-md hover:underline focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none">
        <span class="grid h-14 w-10 shrink-0 place-items-center overflow-hidden rounded border bg-muted">
          <img v-if="row.cover_url" :src="row.cover_url" alt="" class="size-full object-cover" loading="lazy" />
          <Clapperboard v-else class="size-3.5 text-muted-foreground" aria-hidden="true" />
        </span>
        <span class="min-w-0">
          <span class="block truncate font-medium">{{ row.name }}</span>
          <span v-if="categoryName(row.category_id)" class="block truncate text-xs text-muted-foreground">{{ categoryName(row.category_id) }}</span>
        </span>
      </RouterLink>
    </template>
    <template #cell-id="{ row }"><span class="text-muted-foreground tabular">{{ row.id }}</span></template>
    <template #cell-viewers="{ row }"><ViewersCount :n="row.viewers ?? 0" :target="{ kind: 'series', id: row.id, name: row.name }" /></template>
    <template #cell-node_ids="{ row }"><span :class="!row.node_ids?.length && 'text-muted-foreground'">{{ serverNames(row.node_ids) ?? t('content.vod.serversAll') }}</span></template>
    <template #cell-enabled="{ row }"><StatusBadge :status="row.enabled === false ? 'disabled' : 'active'" /></template>
    <template #cell-season_count="{ row }">{{ fmt.number(row.season_count) }}</template>
    <template #cell-episode_count="{ row }">{{ fmt.number(row.episode_count) }}</template>
    <template #cell-year="{ row }">{{ row.year ?? t('content.na') }}</template>
    <template #cell-badges="{ row }"><VodBadges :tmdb-id="row.tmdb_id" :tmdb-status="row.tmdb_status" :delivery="row.delivery ?? []" /></template>
    <template #actions="{ row }">
      <Button variant="ghost" size="icon" as-child><RouterLink :to="`/series/${row.id}`" :aria-label="t('content.actions.editName', { name: row.name })"><Pencil /></RouterLink></Button>
      <Button variant="ghost" size="icon" :aria-label="t('content.duplicate.title', { name: row.name })" @click="openDup(row)"><Copy /></Button>
      <Button variant="ghost" size="icon" :aria-label="t('content.actions.deleteName', { name: row.name })" @click="remove(row)"><Trash2 /></Button>
    </template>
  </DataTable>
  <DuplicateDialog v-model:open="dupOpen" kind="series" :item="dupItem" />
</template>
