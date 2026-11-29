<script setup lang="ts">
import { Check, Sparkles, Unlink, Wand2 } from '@lucide/vue'
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/vue-query'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { toast } from 'vue-sonner'
import { epgApi, type Paged } from '@/api/content'
import type { EpgMapping, EpgMappingRow } from '@/api/types'
import DataTable from '@/components/common/DataTable.vue'
import type { Column } from '@/components/common/data-table'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { confirm } from '@/composables/useConfirm'
import { useFormat } from '@/composables/useFormat'
import FilterSelect from '../shared/FilterSelect.vue'
import { QK, bulkToast, useCategories, useListState } from '../shared/lib'
import SearchSelect from '../shared/SearchSelect.vue'

/** Which guide channel each stream uses. Unmapped first, with the best automatic match ready to accept. */
const { t } = useI18n()
const fmt = useFormat()
const qc = useQueryClient()
const { page, perPage, sort, search, filter, params } = useListState(['state', 'category_id'] as const)
const state = computed({ get: () => filter.state.value || 'unmapped', set: (v: string) => (filter.state.value = v === 'unmapped' ? '' : v) })
const query = computed(() => ({ ...params.value, state: state.value }))
const key = computed(() => [QK, 'epg-mapping', query.value])
const list = useQuery({ queryKey: key, queryFn: () => epgApi.mapping(query.value), placeholderData: keepPreviousData })
const rows = computed(() => list.data.value?.data ?? [])
const categories = useCategories('live')

const columns = computed<Column[]>(() => [
  { key: 'stream_name', label: t('content.epg.stream'), mobile: 'title', hideable: false },
  { key: 'epg_channel', label: t('content.epg.mappedTo'), mobile: 'meta', hideable: false },
  { key: 'suggestion', label: t('content.epg.suggestion'), mobile: 'meta' },
])

const findChannels = (q: string) => epgApi.channels({ q, per_page: 20 }).then((r) => r.data.map((c) => ({ value: c.id, label: c.display_name, hint: c.xmltv_id })))

/** Optimistic: the row shows the new channel at once. A refetch settles it. */
const map = useMutation({
  mutationFn: (m: EpgMapping[]) => epgApi.setMapping(m),
  onMutate: (m) => {
    const prev = qc.getQueryData<Paged<EpgMappingRow>>(key.value)
    if (prev)
      qc.setQueryData<Paged<EpgMappingRow>>(key.value, {
        ...prev,
        data: prev.data.map((r) => {
          const hit = m.find((x) => x.stream_id === r.stream_id)
          if (!hit) return r
          const ch = hit.epg_channel_id == null ? undefined : r.suggestion?.epg_channel?.id === hit.epg_channel_id ? r.suggestion.epg_channel : r.epg_channel
          return { ...r, epg_channel: ch }
        }),
      })
    return { prev }
  },
  onError: (_e, _v, ctx) => ctx?.prev && qc.setQueryData(key.value, ctx.prev),
  onSuccess: (r) => bulkToast(r, t),
  onSettled: () => {
    void qc.invalidateQueries({ queryKey: [QK, 'epg-mapping'] })
    void qc.invalidateQueries({ queryKey: [QK, 'streams'] })
  },
})
const accept = (r: EpgMappingRow) => r.stream_id && r.suggestion?.epg_channel && map.mutate([{ stream_id: r.stream_id, epg_channel_id: r.suggestion.epg_channel.id }])
const withSuggestion = computed(() => rows.value.filter((r) => r.stream_id && r.suggestion?.epg_channel && !r.epg_channel))
function acceptPage() {
  map.mutate(withSuggestion.value.map((r) => ({ stream_id: r.stream_id!, epg_channel_id: r.suggestion!.epg_channel!.id })))
}

const auto = useMutation({
  mutationFn: () => epgApi.auto({ apply: true, min_score: 0.85 }),
  onSuccess: (r) => toast.success(t('content.epg.autoApplied', { count: r.applied }, r.applied)),
  onSettled: () => qc.invalidateQueries({ queryKey: [QK, 'epg-mapping'] }),
})
async function autoAll() {
  if (await confirm({ title: t('content.epg.autoTitle'), description: t('content.epg.autoBody'), confirmText: t('content.epg.autoConfirm') })) auto.mutate()
}
const stateOptions = computed(() => [
  { value: 'mapped', label: t('content.epg.state.mapped') },
  { value: 'all', label: t('content.epg.state.all') },
])
const score = (s?: number) => fmt.percent(s ?? 0, 0)
</script>

<template>
  <DataTable
    v-model:page="page"
    v-model:per-page="perPage"
    v-model:sort="sort"
    v-model:search="search"
    :columns="columns"
    :rows="rows"
    row-key="stream_id"
    :total="list.data.value?.meta.total ?? 0"
    :loading="list.isPending.value"
    :refreshing="list.isPlaceholderData.value"
    storage-key="content-epg-mapping"
    :label="t('content.epg.mapping')"
  >
    <template #toolbar>
      <FilterSelect :model-value="state === 'unmapped' ? '' : state" :label="t('content.epg.show')" :options="stateOptions" @update:model-value="(v) => (state = v || 'unmapped')" />
      <FilterSelect v-model="filter.category_id.value" :label="t('content.fields.category')" :options="(categories.data.value ?? []).map((c) => ({ value: String(c.id), label: c.name }))" />
      <span class="flex-1" />
      <Button variant="outline" :disabled="!withSuggestion.length || map.isPending.value" @click="acceptPage"><Check /> {{ t('content.epg.acceptPage', { count: withSuggestion.length }, withSuggestion.length) }}</Button>
      <Button :disabled="auto.isPending.value" @click="autoAll"><Wand2 /> {{ t('content.epg.autoMap') }}</Button>
    </template>
    <template #empty>{{ state === 'unmapped' ? t('content.epg.allMapped') : t('table.empty') }}</template>
    <template #cell-stream_name="{ row }"><span class="font-medium">{{ row.stream_name }}</span></template>
    <template #cell-epg_channel="{ row }">
      <div class="flex min-w-56 items-center gap-1.5">
        <SearchSelect
          class="flex-1"
          :model-value="row.epg_channel?.id ?? null"
          cache-key="epg-channels"
          :fetch="findChannels"
          :selected-label="row.epg_channel?.display_name"
          :aria-label="t('content.epg.mapFor', { name: row.stream_name })"
          :placeholder="t('content.epg.notMapped')"
          @update:model-value="(v) => v != null && row.stream_id && map.mutate([{ stream_id: row.stream_id, epg_channel_id: v }])"
        />
        <Button
          v-if="row.epg_channel"
          variant="ghost"
          size="icon"
          :aria-label="t('content.epg.unmap', { name: row.stream_name })"
          @click="row.stream_id && map.mutate([{ stream_id: row.stream_id, epg_channel_id: null }])"
        >
          <Unlink />
        </Button>
      </div>
    </template>
    <template #cell-suggestion="{ row }">
      <div v-if="row.suggestion?.epg_channel && !row.epg_channel" class="flex items-center gap-2">
        <Sparkles class="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
        <span class="min-w-0 truncate">{{ row.suggestion.epg_channel.display_name }}</span>
        <Badge variant="outline" class="tabular">{{ score(row.suggestion.score) }}</Badge>
        <Button size="sm" variant="outline" :aria-label="t('content.epg.acceptFor', { name: row.stream_name, channel: row.suggestion.epg_channel.display_name })" @click="accept(row)">
          <Check /> {{ t('content.epg.accept') }}
        </Button>
      </div>
      <span v-else class="text-muted-foreground">{{ t('content.na') }}</span>
    </template>
  </DataTable>
</template>
