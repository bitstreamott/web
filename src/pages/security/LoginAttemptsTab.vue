<script setup lang="ts">
import { Ban, KeyRound } from '@lucide/vue'
import { keepPreviousData, useQuery } from '@tanstack/vue-query'
import { refDebounced } from '@vueuse/core'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { securityApi } from '@/api/ops'
import DataTable from '@/components/common/DataTable.vue'
import type { Column } from '@/components/common/data-table'
import CountryFlag from '@/components/common/CountryFlag.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import QueryError from '@/components/common/QueryError.vue'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { useFormat } from '@/composables/useFormat'
import { useListState } from '@/composables/useListState'
import ListFilter from './ListFilter.vue'

defineEmits<{ block: [ip: string] }>()
const { t } = useI18n()
const fmt = useFormat()
const list = useListState({ filters: ['kind', 'success', 'ip'] })
const params = refDebounced(list.params, 300)

const q = useQuery({
  queryKey: ['ops', 'login-attempts', params],
  queryFn: () => securityApi.loginAttempts(params.value),
  placeholderData: keepPreviousData,
  refetchInterval: 30_000,
  meta: { silent: true },
})
const rows = computed(() => q.data.value?.data ?? [])

const columns = computed<Column[]>(() => [
  { key: 'username', label: t('ops.security.attempts.username'), mobile: 'title', hideable: false },
  { key: 'success', label: t('ops.security.attempts.result'), mobile: 'badge', hideable: false },
  { key: 'at', label: t('ops.security.attempts.time'), mobile: 'meta' },
  { key: 'kind', label: t('ops.security.attempts.kind'), mobile: 'meta' },
  { key: 'ip', label: t('ops.security.attempts.ip'), mobile: 'meta' },
  { key: 'user_agent', label: t('ops.security.attempts.userAgent'), mobile: false },
])
</script>

<template>
  <QueryError v-if="q.isError.value" :error="q.error.value" @retry="q.refetch()" />
  <DataTable
    v-else
    v-model:page="list.page.value"
    v-model:per-page="list.perPage.value"
    v-model:search="list.search.value"
    :columns="columns"
    :rows="rows"
    row-key="id"
    :total="q.data.value?.meta.total ?? 0"
    :loading="q.isFetching.value"
    :label="t('ops.security.tabs.attempts')"
    storage-key="login-attempts"
  >
    <template #toolbar>
      <ListFilter
        v-model="list.filters.kind.value"
        :label="t('ops.security.attempts.kind')"
        :all-label="t('ops.security.attempts.allKinds')"
        :options="[
          { value: 'panel', label: t('ops.security.attempts.kinds.panel') },
          { value: 'line', label: t('ops.security.attempts.kinds.line') },
        ]"
      />
      <ListFilter
        v-model="list.filters.success.value"
        :label="t('ops.security.attempts.result')"
        :all-label="t('ops.security.attempts.allResults')"
        :options="[
          { value: 'false', label: t('ops.security.attempts.failed') },
          { value: 'true', label: t('ops.security.attempts.success') },
        ]"
      />
      <input
        type="search"
        :value="list.filters.ip.value"
        :placeholder="t('ops.security.attempts.ipFilter')"
        :aria-label="t('ops.security.attempts.ipFilter')"
        inputmode="decimal"
        autocapitalize="off"
        spellcheck="false"
        class="h-10 w-40 rounded-lg border border-input bg-card px-3 font-mono text-sm outline-none placeholder:font-sans placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 md:h-8"
        @change="list.filters.ip.value = ($event.target as HTMLInputElement).value.trim()"
      />
    </template>
    <template #cell-success="{ row }">
      <span class="inline-flex flex-col items-start gap-0.5">
        <Badge :variant="row.success ? 'secondary' : 'destructive'">{{ row.success ? t('ops.security.attempts.success') : t('ops.security.attempts.failed') }}</Badge>
        <span v-if="!row.success && row.reason" class="font-mono text-[11px] text-muted-foreground">{{ row.reason }}</span>
      </span>
    </template>
    <template #cell-at="{ row }">
      <time :datetime="row.at" :title="fmt.dateTime(row.at)">{{ fmt.relative(row.at) }}</time>
    </template>
    <template #cell-kind="{ row }">{{ t(`ops.security.attempts.kinds.${row.kind}`) }}</template>
    <template #cell-ip="{ row }">
      <span class="inline-flex items-center gap-1.5 font-mono text-[13px]">
        <CountryFlag :code="row.country_code" />
        {{ row.ip }}
      </span>
    </template>
    <template #cell-user_agent="{ row }">
      <span class="block max-w-64 truncate text-muted-foreground" :title="row.user_agent">{{ row.user_agent || '-' }}</span>
    </template>
    <template #actions="{ row }">
      <Button v-if="!row.success" variant="ghost" size="sm" :aria-label="t('ops.security.attempts.blockFor', { ip: row.ip })" @click="$emit('block', row.ip)">
        <Ban /> {{ t('ops.security.attempts.block') }}
      </Button>
    </template>
    <template #empty>
      <EmptyState :icon="KeyRound" :title="t('ops.security.attempts.emptyTitle')" :description="t('ops.security.attempts.emptyBody')" />
    </template>
  </DataTable>
</template>
