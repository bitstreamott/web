<script setup lang="ts">
import { ChevronLeft, ChevronRight, Copy, Film, FlaskConical, FolderInput, LayoutGrid, Layers, ListChecks, Pencil, Plus, Power, PowerOff, Rows3, Search, Star, Trash2, Upload } from '@lucide/vue'
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/vue-query'
import { useStorage } from '@vueuse/core'
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { RouterLink } from 'vue-router'
import { moviesApi } from '@/api/content'
import type { Movie, MovieBulkAction } from '@/api/types'
import DataTable from '@/components/common/DataTable.vue'
import ViewersCount from '../shared/ViewersCount.vue'
import type { Column } from '@/components/common/data-table'
import EmptyState from '@/components/common/EmptyState.vue'
import PageHeader from '@/components/common/PageHeader.vue'
import StatusBadge from '@/components/common/StatusBadge.vue'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Skeleton } from '@/components/ui/skeleton'
import { confirm } from '@/composables/useConfirm'
import { useFormat } from '@/composables/useFormat'
import FilterSelect from '../shared/FilterSelect.vue'
import { QK, bulkToast, duplicateMany, useBouquets, useCategories, useListState, useNodeNames } from '../shared/lib'
import DuplicateDialog from '../shared/DuplicateDialog.vue'
import PickDialog from '../shared/PickDialog.vue'
import TmdbReview from './TmdbReview.vue'
import VodBulkExtra from './VodBulkExtra.vue'

/** Movies with a poster grid or a table. The choice is remembered per browser. */
const { t } = useI18n()
const fmt = useFormat()
const qc = useQueryClient()
// The table (one movie per row) is the default; the poster grid stays one click away.
const view = useStorage<'grid' | 'table'>('bs-movies-view-v2', 'table')
const { page, perPage, sort, search, filter, params } = useListState(['category_id', 'enabled'] as const, { sort: '-created_at' })
const selected = ref<(string | number)[]>([])

const list = useQuery({
  queryKey: computed(() => [QK, 'movies', params.value]),
  queryFn: () => moviesApi.list(params.value),
  placeholderData: keepPreviousData,
})
const rows = computed(() => list.data.value?.data ?? [])
const total = computed(() => list.data.value?.meta.total ?? 0)
const categories = useCategories('movie')
const bouquets = useBouquets()
const categoryName = (id?: number | null) => categories.data.value?.find((c) => c.id === id)?.name
const serverNames = useNodeNames()
const isEmpty = computed(() => list.isSuccess.value && !search.value && !filter.category_id.value && !filter.enabled.value && total.value === 0)
const pages = computed(() => Math.max(1, Math.ceil(total.value / perPage.value)))

const columns = computed<Column[]>(() => [
  { key: 'id', label: 'ID', sortable: true, mobile: false },
  { key: 'name', label: t('content.fields.name'), sortable: true, mobile: 'title', hideable: false },
  { key: 'node_ids', label: t('content.vod.servers'), mobile: false },
  { key: 'viewers', label: t('content.vod.watching'), align: 'right', mobile: 'meta' },
  { key: 'enabled', label: t('content.fields.status'), mobile: 'badge' },
  { key: 'year', label: t('content.vod.year'), sortable: true, align: 'right', mobile: 'meta' },
  { key: 'rating', label: t('content.vod.rating'), sortable: true, align: 'right', mobile: 'meta' },
  { key: 'duration_s', label: t('content.vod.duration'), align: 'right', mobile: 'meta' },
  { key: 'created_at', label: t('content.vod.added'), sortable: true, mobile: false },
])

const bulk = useMutation({
  mutationFn: (v: { ids: number[]; action: MovieBulkAction; params?: Record<string, unknown> }) => moviesApi.bulk(v.ids, v.action, v.params),
  onSuccess: (r) => {
    bulkToast(r, t)
    selected.value = []
  },
  onSettled: () => qc.invalidateQueries({ queryKey: [QK, 'movies'] }),
})
const dupItem = ref<Movie | null>(null)
const dupOpen = ref(false)
function openDup(m: Movie) {
  dupItem.value = m
  dupOpen.value = true
}
async function bulkDuplicate() {
  await duplicateMany(selected.value.map(Number), new Map(rows.value.map((m) => [m.id, m.name])), moviesApi.duplicate, t)
  selected.value = []
  void qc.invalidateQueries({ queryKey: [QK, 'movies'] })
}
const run = (action: MovieBulkAction, p?: Record<string, unknown>) => bulk.mutate({ ids: selected.value.map(Number), action, params: p })
async function remove(ids: number[], name?: string) {
  const n = ids.length
  if (
    await confirm({
      title: name ? t('content.vod.confirmDeleteOne', { name }) : t('content.vod.confirmDelete', { count: n }, n),
      description: t('content.vod.confirmDeleteBody'),
      confirmText: t('content.actions.delete'),
      destructive: true,
    })
  )
    bulk.mutate({ ids, action: 'delete' })
}
const pickCategory = ref(false)
const pickBouquets = ref(false)
const selectPage = (on: boolean) => {
  const ids = rows.value.map((m) => m.id)
  selected.value = on ? [...new Set([...selected.value, ...ids])] : selected.value.filter((k) => !ids.includes(Number(k)))
}
const toggleSel = (id: number, on: boolean) => (selected.value = on ? [...selected.value, id] : selected.value.filter((k) => k !== id))
const enabledOptions = computed(() => [
  { value: 'true', label: t('status.active') },
  { value: 'false', label: t('status.disabled') },
])
const sub = (m: Movie) => [m.year, categoryName(m.category_id)].filter(Boolean).join(' · ')
</script>

<template>
  <PageHeader :title="t('content.vod.moviesTitle')" :description="t('content.vod.moviesSubtitle')">
    <template #actions>
      <div class="inline-flex rounded-lg border p-0.5" role="group" :aria-label="t('content.vod.view')">
        <Button :variant="view === 'grid' ? 'secondary' : 'ghost'" size="sm" :aria-pressed="view === 'grid'" @click="view = 'grid'"><LayoutGrid /> {{ t('content.vod.grid') }}</Button>
        <Button :variant="view === 'table' ? 'secondary' : 'ghost'" size="sm" :aria-pressed="view === 'table'" @click="view = 'table'"><Rows3 /> {{ t('content.vod.table') }}</Button>
      </div>
      <Button variant="outline" as-child><RouterLink :to="{ path: '/import', query: { kind: 'movie' } }"><Upload /> {{ t('content.import.cta') }}</RouterLink></Button>
      <Button as-child><RouterLink to="/movies/new"><Plus /> {{ t('content.vod.addMovie') }}</RouterLink></Button>
    </template>
  </PageHeader>
  <TmdbReview kind="movie" />

  <EmptyState v-if="isEmpty" :icon="Film" :title="t('content.vod.moviesEmpty')" :description="t('content.vod.moviesEmptyBody')">
    <Button as-child><RouterLink to="/movies/new"><Plus /> {{ t('content.vod.addMovie') }}</RouterLink></Button>
    <Button variant="outline" as-child><RouterLink :to="{ path: '/import', query: { kind: 'movie' } }"><Upload /> {{ t('content.import.cta') }}</RouterLink></Button>
  </EmptyState>

  <DataTable
    v-else-if="view === 'table'"
    v-model:page="page"
    v-model:per-page="perPage"
    v-model:sort="sort"
    v-model:search="search"
    v-model:selected="selected"
    :columns="columns"
    :rows="rows"
    row-key="id"
    :total="total"
    :loading="list.isPending.value"
    :refreshing="list.isPlaceholderData.value"
    selectable
    storage-key="content-movies"
    :label="t('content.vod.moviesTitle')"
  >
    <template #toolbar>
      <FilterSelect v-model="filter.category_id.value" :label="t('content.fields.category')" :options="(categories.data.value ?? []).map((c) => ({ value: String(c.id), label: c.name }))" />
      <FilterSelect v-model="filter.enabled.value" :label="t('content.fields.status')" :options="enabledOptions" />
    </template>
    <template #bulk>
      <Button variant="outline" size="sm" @click="run('enable')"><Power /> {{ t('content.actions.enable') }}</Button>
      <Button variant="outline" size="sm" @click="run('disable')"><PowerOff /> {{ t('content.actions.disable') }}</Button>
      <Button variant="outline" size="sm" @click="pickCategory = true"><FolderInput /> {{ t('content.actions.moveCategory') }}</Button>
      <Button variant="outline" size="sm" @click="pickBouquets = true"><Layers /> {{ t('content.actions.addToBouquets') }}</Button>
      <VodBulkExtra kind="movie" :ids="selected.map(Number)" @done="selected = []" />
      <Button variant="outline" size="sm" @click="run('probe')"><FlaskConical /> {{ t('content.vod.probe') }}</Button>
      <Button variant="outline" size="sm" @click="bulkDuplicate"><Copy /> {{ t('content.actions.duplicate') }}</Button>
      <Button variant="destructive" size="sm" @click="remove(selected.map(Number))"><Trash2 /> {{ t('content.actions.delete') }}</Button>
    </template>
    <template #cell-name="{ row }">
      <RouterLink :to="`/movies/${row.id}`" class="flex min-w-0 items-center gap-2.5 rounded-md hover:underline focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none">
        <span class="grid h-14 w-10 shrink-0 place-items-center overflow-hidden rounded border bg-muted">
          <img v-if="row.poster_url" :src="row.poster_url" alt="" class="size-full object-cover" loading="lazy" />
          <Film v-else class="size-3.5 text-muted-foreground" aria-hidden="true" />
        </span>
        <span class="min-w-0">
          <span class="block truncate font-medium">{{ row.name }}</span>
          <span v-if="categoryName(row.category_id)" class="block truncate text-xs text-muted-foreground">{{ categoryName(row.category_id) }}</span>
        </span>
      </RouterLink>
    </template>
    <template #cell-id="{ row }"><span class="text-muted-foreground tabular">{{ row.id }}</span></template>
    <template #cell-viewers="{ row }"><ViewersCount :n="row.viewers ?? 0" /></template>
    <template #cell-node_ids="{ row }"><span :class="!row.node_ids?.length && 'text-muted-foreground'">{{ serverNames(row.node_ids) ?? t('content.vod.serversAll') }}</span></template>
    <template #cell-enabled="{ row }"><StatusBadge :status="row.enabled === false ? 'disabled' : 'active'" /></template>
    <template #cell-year="{ row }">{{ row.year ?? t('content.na') }}</template>
    <template #cell-rating="{ row }">{{ row.rating != null ? fmt.number(row.rating, { maximumFractionDigits: 1 }) : t('content.na') }}</template>
    <template #cell-duration_s="{ row }">{{ row.duration_s ? fmt.duration(row.duration_s) : t('content.na') }}</template>
    <template #cell-created_at="{ row }">{{ fmt.date(row.created_at) }}</template>
    <template #actions="{ row }">
      <Button variant="ghost" size="icon" as-child><RouterLink :to="`/movies/${row.id}`" :aria-label="t('content.actions.editName', { name: row.name })"><Pencil /></RouterLink></Button>
      <Button variant="ghost" size="icon" :aria-label="t('content.duplicate.title', { name: row.name })" @click="openDup(row)"><Copy /></Button>
      <Button variant="ghost" size="icon" :aria-label="t('content.actions.deleteName', { name: row.name })" @click="remove([row.id], row.name)"><Trash2 /></Button>
    </template>
  </DataTable>

  <!-- Poster grid -->
  <div v-else class="flex flex-col gap-4">
    <div class="flex flex-wrap items-center gap-2">
      <div class="relative w-full sm:w-72">
        <Search class="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
        <input
          type="search"
          :value="search"
          :placeholder="t('table.search')"
          :aria-label="t('table.search')"
          class="h-10 w-full rounded-lg border border-input bg-card pr-3 pl-8 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 md:h-8"
          @input="search = ($event.target as HTMLInputElement).value"
        />
      </div>
      <FilterSelect v-model="filter.category_id.value" :label="t('content.fields.category')" :options="(categories.data.value ?? []).map((c) => ({ value: String(c.id), label: c.name }))" />
      <FilterSelect v-model="filter.enabled.value" :label="t('content.fields.status')" :options="enabledOptions" />
    </div>
    <div v-if="selected.length" class="flex flex-wrap items-center gap-2 rounded-lg border border-primary/25 bg-accent/50 px-3 py-2 text-sm" role="region" :aria-label="t('table.bulkActions')">
      <span class="font-medium">{{ t('table.selected', { count: selected.length }, selected.length) }}</span>
      <Button variant="outline" size="sm" @click="run('enable')"><Power /> {{ t('content.actions.enable') }}</Button>
      <Button variant="outline" size="sm" @click="run('disable')"><PowerOff /> {{ t('content.actions.disable') }}</Button>
      <Button variant="outline" size="sm" @click="pickCategory = true"><FolderInput /> {{ t('content.actions.moveCategory') }}</Button>
      <Button variant="outline" size="sm" @click="pickBouquets = true"><Layers /> {{ t('content.actions.addToBouquets') }}</Button>
      <VodBulkExtra kind="movie" :ids="selected.map(Number)" @done="selected = []" />
      <Button variant="outline" size="sm" @click="bulkDuplicate"><Copy /> {{ t('content.actions.duplicate') }}</Button>
      <Button variant="destructive" size="sm" @click="remove(selected.map(Number))"><Trash2 /> {{ t('content.actions.delete') }}</Button>
      <Button variant="ghost" size="sm" class="ml-auto" @click="selected = []">{{ t('table.clearSelection') }}</Button>
    </div>
    <div v-if="rows.length" class="flex flex-wrap items-center gap-2">
      <Button variant="outline" size="sm" @click="selectPage(true)"><ListChecks /> {{ t('table.selectVisible', { count: rows.length }) }}</Button>
      <Button v-if="rows.some((m) => selected.includes(m.id))" variant="ghost" size="sm" @click="selectPage(false)">{{ t('table.deselectVisible') }}</Button>
    </div>
    <!-- New page or filter with old posters on screen: thin bar, no skeletons. Zero net height. -->
    <div :class="['-my-[9px] h-0.5 overflow-hidden rounded-full', list.isPlaceholderData.value && 'bs-progress']" aria-hidden="true" />
    <span v-if="list.isPending.value" class="sr-only" role="status">{{ t('common.loading') }}</span>
    <ul class="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 2xl:grid-cols-7" :aria-label="t('content.vod.moviesTitle')" :aria-busy="list.isPending.value">
      <template v-if="list.isPending.value">
        <li v-for="i in 10" :key="i"><Skeleton class="aspect-[2/3] w-full rounded-lg" /><Skeleton class="mt-2 h-4 w-3/4" /></li>
      </template>
      <li v-else-if="!rows.length" class="col-span-full py-12 text-center text-sm text-muted-foreground">{{ t('table.empty') }}</li>
      <li v-for="m in rows" v-else :key="m.id" class="group relative">
        <RouterLink :to="`/movies/${m.id}`" class="block rounded-lg focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none">
          <div :class="['relative aspect-[2/3] overflow-hidden rounded-lg border bg-muted', selected.includes(m.id) && 'ring-2 ring-primary', m.enabled === false && 'opacity-60']">
            <img v-if="m.poster_url" :src="m.poster_url" alt="" class="size-full object-cover transition-transform group-hover:scale-[1.02]" loading="lazy" />
            <div v-else class="grid size-full place-items-center"><Film class="size-8 text-muted-foreground" aria-hidden="true" /></div>
            <span v-if="m.rating != null" class="absolute right-1.5 bottom-1.5 inline-flex items-center gap-0.5 rounded bg-background/90 px-1.5 py-0.5 text-[11px] font-medium tabular">
              <Star class="size-3" aria-hidden="true" />{{ fmt.number(m.rating, { maximumFractionDigits: 1 }) }}
            </span>
            <span v-if="m.enabled === false" class="absolute bottom-1.5 left-1.5"><StatusBadge status="disabled" size="sm" /></span>
          </div>
          <p class="mt-2 truncate text-sm font-medium">{{ m.name }}</p>
          <p class="truncate text-xs text-muted-foreground">{{ sub(m) || ' ' }}</p>
        </RouterLink>
        <div class="absolute top-1.5 left-1.5 rounded bg-background/90 p-1 opacity-100 transition-opacity md:opacity-0 md:group-focus-within:opacity-100 md:group-hover:opacity-100" :class="selected.includes(m.id) && 'md:opacity-100'">
          <Checkbox :model-value="selected.includes(m.id)" :aria-label="t('table.selectRow', { name: m.name })" @update:model-value="(v) => toggleSel(m.id, v === true)" />
        </div>
      </li>
    </ul>
    <div v-if="rows.length" class="flex flex-wrap items-center gap-2">
      <Button variant="outline" size="sm" @click="selectPage(true)"><ListChecks /> {{ t('table.selectVisible', { count: rows.length }) }}</Button>
      <Button v-if="rows.some((m) => selected.includes(m.id))" variant="ghost" size="sm" @click="selectPage(false)">{{ t('table.deselectVisible') }}</Button>
    </div>
    <nav class="flex items-center justify-between gap-3 text-sm text-muted-foreground" :aria-label="t('table.pagination')">
      <span class="tabular">{{ t('table.range', { from: total ? (page - 1) * perPage + 1 : 0, to: Math.min(total, page * perPage), total }) }}</span>
      <div class="flex items-center gap-2">
        <span class="tabular">{{ t('table.pageOf', { page, pages }) }}</span>
        <Button variant="outline" size="icon" class="size-10 md:size-8" :disabled="page <= 1" :aria-label="t('table.previous')" @click="page--"><ChevronLeft /></Button>
        <Button variant="outline" size="icon" class="size-10 md:size-8" :disabled="page >= pages" :aria-label="t('table.next')" @click="page++"><ChevronRight /></Button>
      </div>
    </nav>
  </div>

  <PickDialog
    v-model:open="pickCategory"
    :title="t('content.actions.moveCategory')"
    :description="t('content.bulk.forSelected', { count: selected.length }, selected.length)"
    :options="(categories.data.value ?? []).map((c) => ({ value: c.id, label: c.name }))"
    :confirm-text="t('content.actions.move')"
    :empty-text="t('content.categories.noneYet')"
    @confirm="(v) => run('set_category', { category_id: v[0] })"
  />
  <PickDialog
    v-model:open="pickBouquets"
    multiple
    :title="t('content.actions.addToBouquets')"
    :description="t('content.bulk.forSelected', { count: selected.length }, selected.length)"
    :options="(bouquets.data.value ?? []).map((b) => ({ value: b.id, label: b.name }))"
    :confirm-text="t('content.actions.add')"
    :empty-text="t('content.bouquets.noneYet')"
    @confirm="(v) => run('add_to_bouquets', { bouquet_ids: v })"
  />
  <DuplicateDialog v-model:open="dupOpen" kind="movie" :item="dupItem" />
</template>
