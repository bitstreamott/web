<script setup lang="ts">
import { keepPreviousData, useQuery } from '@tanstack/vue-query'
import { refDebounced } from '@vueuse/core'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { settingsApi } from '@/api/ops'
import type { AuditEntry } from '@/api/types'
import DataTable from '@/components/common/DataTable.vue'
import QueryError from '@/components/common/QueryError.vue'
import type { Column } from '@/components/common/data-table'
import { useFormat } from '@/composables/useFormat'
import { useListState } from '@/composables/useListState'

const { t } = useI18n()
const fmt = useFormat()
const list = useListState({ filters: ['action', 'target_type', 'from', 'to'] })
const params = refDebounced(
  computed(() => {
    const p = { ...list.params.value }
    // Date inputs give a day; the API wants RFC 3339. "to" covers the whole day.
    if (p.from) p.from = new Date(`${p.from}T00:00:00`).toISOString()
    if (p.to) p.to = new Date(`${p.to}T23:59:59`).toISOString()
    return p
  }),
  300,
)
const q = useQuery({ queryKey: ['audit', params], queryFn: () => settingsApi.audit(params.value), placeholderData: keepPreviousData, meta: { silent: true } })

const columns = computed<Column[]>(() => [
  { key: 'action', label: t('ops.settings.audit.action'), mobile: 'title', hideable: false },
  { key: 'at', label: t('ops.settings.audit.when'), mobile: 'badge' },
  { key: 'actor', label: t('ops.settings.audit.who') },
  { key: 'target', label: t('ops.settings.audit.target') },
  { key: 'ip', label: 'IP', defaultHidden: true },
  { key: 'details', label: t('ops.settings.audit.details'), mobile: false, class: 'max-w-80' },
])

const details = (e: AuditEntry) =>
  Object.entries(e.details ?? {})
    .map(([k, v]) => `${k}=${typeof v === 'string' ? v : JSON.stringify(v)}`)
    .join('  ')

const inputCls =
  'h-10 rounded-lg border border-input bg-card px-3 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 md:h-8 dark:bg-input/30'
</script>

<template>
  <QueryError v-if="q.error.value" :error="q.error.value" @retry="q.refetch()" />
  <DataTable
    v-else
    v-model:page="list.page.value"
    v-model:per-page="list.perPage.value"
    v-model:search="list.search.value"
    :columns="columns"
    :rows="q.data.value?.data ?? []"
    row-key="id"
    :total="q.data.value?.meta.total ?? 0"
    :loading="q.isFetching.value"
    storage-key="audit"
    :label="t('ops.settings.sections.auditLog')"
    :search-placeholder="t('ops.settings.audit.search')"
  >
    <template #filters>
      <input v-model.lazy="list.filters.action.value" :class="[inputCls, 'w-full sm:w-44']" :placeholder="t('ops.settings.audit.action')" :aria-label="t('ops.settings.audit.filterAction')" autocapitalize="off" spellcheck="false" />
      <input v-model.lazy="list.filters.target_type.value" :class="[inputCls, 'w-full sm:w-44']" :placeholder="t('ops.settings.audit.target')" :aria-label="t('ops.settings.audit.filterTarget')" autocapitalize="off" spellcheck="false" />
      <div class="flex w-full items-center gap-2 sm:w-auto">
        <span class="text-sm text-muted-foreground">{{ t('ops.settings.audit.from') }}</span>
        <input v-model="list.filters.from.value" type="date" :class="[inputCls, 'min-w-0 flex-1 sm:w-40 sm:flex-none']" :aria-label="t('ops.settings.audit.from')" :title="t('ops.settings.audit.from')" />
        <span class="text-sm text-muted-foreground">{{ t('ops.settings.audit.to') }}</span>
        <input v-model="list.filters.to.value" type="date" :class="[inputCls, 'min-w-0 flex-1 sm:w-40 sm:flex-none']" :aria-label="t('ops.settings.audit.to')" :title="t('ops.settings.audit.to')" />
      </div>
    </template>
    <template #cell-action="{ row }"><span class="font-mono text-[13px]">{{ row.action }}</span></template>
    <template #cell-at="{ row }">
      <time :datetime="row.at" :title="fmt.dateTime(row.at)" class="text-xs whitespace-nowrap text-muted-foreground">{{ fmt.relative(row.at) }}</time>
    </template>
    <template #cell-actor="{ row }">
      <span v-if="row.actor">{{ row.actor.username }}</span>
      <span v-if="row.api_key_prefix" class="ml-1 font-mono text-xs text-muted-foreground">{{ t('ops.settings.audit.viaKey', { prefix: row.api_key_prefix }) }}</span>
      <span v-if="!row.actor && !row.api_key_prefix" class="text-muted-foreground">{{ t('ops.settings.audit.system') }}</span>
    </template>
    <template #cell-target="{ row }">
      <span v-if="row.target_type">{{ row.target_type }}<span v-if="row.target_id" class="text-muted-foreground"> #{{ row.target_id }}</span></span>
    </template>
    <template #cell-ip="{ row }"><span class="font-mono text-xs">{{ row.ip }}</span></template>
    <template #cell-details="{ row }">
      <span class="block truncate font-mono text-xs text-muted-foreground" :title="details(row)">{{ details(row) }}</span>
    </template>
    <template #empty>{{ t('ops.settings.audit.empty') }}</template>
  </DataTable>
</template>
