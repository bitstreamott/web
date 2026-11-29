<script setup lang="ts">
import { CalendarRange, CircleCheck, CircleDashed, LoaderCircle, Pencil, Plus, RefreshCw, Trash2, TriangleAlert } from '@lucide/vue'
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/vue-query'
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { toast } from 'vue-sonner'
import { epgApi } from '@/api/content'
import type { EpgSource } from '@/api/types'
import DataTable from '@/components/common/DataTable.vue'
import type { Column } from '@/components/common/data-table'
import EmptyState from '@/components/common/EmptyState.vue'
import StatusBadge from '@/components/common/StatusBadge.vue'
import { Button } from '@/components/ui/button'
import { confirm } from '@/composables/useConfirm'
import { useFormat } from '@/composables/useFormat'
import { QK, useListState } from '../shared/lib'
import EpgSourceDialog from './EpgSourceDialog.vue'

const { t } = useI18n()
const fmt = useFormat()
const qc = useQueryClient()
const { page, perPage, sort, search, params } = useListState([], { sort: '-priority' })
const list = useQuery({
  queryKey: computed(() => [QK, 'epg-sources', params.value]),
  queryFn: () => epgApi.sources.list(params.value),
  placeholderData: keepPreviousData,
  // Poll while a refresh runs so the status updates by itself.
  refetchInterval: (q) => (q.state.data?.data.some((s) => s.last_status === 'running') ? 4000 : false),
})
const rows = computed(() => list.data.value?.data ?? [])
const isEmpty = computed(() => list.isSuccess.value && !search.value && list.data.value?.meta.total === 0)

const columns = computed<Column[]>(() => [
  { key: 'name', label: t('content.fields.name'), sortable: true, mobile: 'title', hideable: false },
  { key: 'last_status', label: t('content.epg.lastRun'), mobile: 'badge', hideable: false },
  { key: 'channel_count', label: t('content.epg.channels'), align: 'right', mobile: 'meta' },
  { key: 'priority', label: t('content.epg.priority'), sortable: true, align: 'right', mobile: 'meta' },
  { key: 'enabled', label: t('content.fields.enabled'), mobile: false },
])
const run: Record<EpgSource['last_status'], { icon: unknown; cls: string }> = {
  ok: { icon: CircleCheck, cls: 'text-success' },
  error: { icon: TriangleAlert, cls: 'text-destructive' },
  running: { icon: LoaderCircle, cls: 'text-info animate-spin' },
  never: { icon: CircleDashed, cls: 'text-muted-foreground' },
}

const refresh = useMutation({
  mutationFn: (s: EpgSource) => epgApi.refresh(s.id),
  onSuccess: (_j, s) => toast.success(t('content.epg.refreshStarted', { name: s.name })),
  onSettled: () => qc.invalidateQueries({ queryKey: [QK, 'epg-sources'] }),
})
async function remove(s: EpgSource) {
  if (await confirm({ title: t('content.epg.confirmDelete', { name: s.name }), description: t('content.epg.confirmDeleteBody'), confirmText: t('content.epg.deleteSource'), destructive: true })) {
    await epgApi.sources.remove(s.id)
    toast.success(t('content.editor.deleted', { name: s.name }))
    void qc.invalidateQueries({ queryKey: [QK, 'epg-sources'] })
  }
}
const dialog = ref(false)
const editing = ref<EpgSource | null>(null)
function openDialog(s: EpgSource | null) {
  editing.value = s
  dialog.value = true
}
const onSaved = () => qc.invalidateQueries({ queryKey: [QK, 'epg-sources'] })
</script>

<template>
  <div class="mb-4 flex justify-end">
    <Button @click="openDialog(null)"><Plus /> {{ t('content.epg.addSource') }}</Button>
  </div>
  <EmptyState v-if="isEmpty" :icon="CalendarRange" :title="t('content.epg.emptyTitle')" :description="t('content.epg.emptyBody')">
    <Button @click="openDialog(null)"><Plus /> {{ t('content.epg.addSource') }}</Button>
  </EmptyState>
  <DataTable
    v-else
    v-model:page="page"
    v-model:per-page="perPage"
    v-model:sort="sort"
    v-model:search="search"
    :columns="columns"
    :rows="rows"
    row-key="id"
    :total="list.data.value?.meta.total ?? 0"
    :loading="list.isPending.value"
    :refreshing="list.isPlaceholderData.value"
    storage-key="content-epg-sources"
    :label="t('content.epg.sources')"
  >
    <template #cell-name="{ row }">
      <span class="block truncate font-medium">{{ row.name }}</span>
      <span class="block max-w-72 truncate font-mono text-xs text-muted-foreground">{{ row.url }}</span>
    </template>
    <template #cell-last_status="{ row }">
      <span class="inline-flex flex-col">
        <span class="inline-flex items-center gap-1.5 text-sm">
          <component :is="run[row.last_status].icon" :class="['size-4', run[row.last_status].cls]" aria-hidden="true" />
          {{ t(`content.epg.status.${row.last_status}`) }}
        </span>
        <span v-if="row.last_status === 'error' && row.last_error" class="max-w-64 truncate text-xs text-destructive" :title="row.last_error">{{ row.last_error }}</span>
        <span v-else-if="row.last_refreshed_at" class="text-xs text-muted-foreground">{{ fmt.relative(row.last_refreshed_at) }}</span>
      </span>
    </template>
    <template #cell-channel_count="{ row }">{{ fmt.number(row.channel_count) }}</template>
    <template #cell-priority="{ row }">{{ row.priority ?? 0 }}</template>
    <template #cell-enabled="{ row }"><StatusBadge :status="row.enabled === false ? 'disabled' : 'active'" size="sm" /></template>
    <template #actions="{ row }">
      <Button variant="ghost" size="sm" :disabled="row.last_status === 'running'" :aria-label="t('content.epg.refreshName', { name: row.name })" @click="refresh.mutate(row)">
        <RefreshCw /> <span class="hidden lg:inline">{{ t('content.epg.refreshNow') }}</span>
      </Button>
      <Button variant="ghost" size="icon" :aria-label="t('content.actions.editName', { name: row.name })" @click="openDialog(row)"><Pencil /></Button>
      <Button variant="ghost" size="icon" :aria-label="t('content.actions.deleteName', { name: row.name })" @click="remove(row)"><Trash2 /></Button>
    </template>
  </DataTable>
  <EpgSourceDialog v-model:open="dialog" :source="editing" @saved="onSaved" />
</template>
