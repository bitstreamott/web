<script setup lang="ts">
import { Copy, KeySquare, Pencil, RotateCw, ShieldAlert, Trash2 } from '@lucide/vue'
import { keepPreviousData, useQuery } from '@tanstack/vue-query'
import { refDebounced } from '@vueuse/core'
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { toast } from 'vue-sonner'
import { settingsApi } from '@/api/ops'
import type { ApiKey } from '@/api/types'
import DataTable from '@/components/common/DataTable.vue'
import QueryError from '@/components/common/QueryError.vue'
import type { Column } from '@/components/common/data-table'
import { Button } from '@/components/ui/button'
import { useFormat } from '@/composables/useFormat'
import { useAuthStore } from '@/stores/auth'

/** The keys of one kind. Page and search are local: two of these share one page. */
// base: for legacy keys, the host their URL starts with (GET /legacy-api urls[0]).
const props = defineProps<{ kind: 'native' | 'legacy'; base?: string }>()
const emit = defineEmits<{ edit: [k: ApiKey]; rotate: [k: ApiKey]; rotateCode: [k: ApiKey]; remove: [k: ApiKey] }>()
const { t } = useI18n()
const fmt = useFormat()
const auth = useAuthStore()

const page = ref(1)
const perPage = ref(10)
const sort = ref('')
const search = ref('')
const q = useQuery({
  queryKey: ['api-keys', props.kind, page, perPage, sort, refDebounced(search, 300)],
  // Admins see every key, resellers' included; the server ignores all for others.
  queryFn: () =>
    settingsApi.apiKeys({ kind: props.kind, page: page.value, per_page: perPage.value, sort: sort.value || undefined, q: search.value || undefined, all: auth.role === 'admin' ? true : undefined }),
  placeholderData: keepPreviousData,
  meta: { silent: true },
})

const columns = computed<Column[]>(() => [
  { key: 'name', label: t('ops.settings.keys.name'), mobile: 'title', hideable: false },
  { key: 'state', label: t('ops.settings.keys.state'), mobile: 'badge' },
  { key: 'prefix', label: t('ops.settings.keys.prefix') },
  ...(props.kind === 'legacy' ? [{ key: 'url', label: t('ops.settings.keys.url') }] : []),
  { key: 'owner', label: t('ops.settings.keys.owner') },
  { key: 'scopes', label: t('ops.settings.keys.scopes') },
  { key: 'last_used_at', label: t('ops.settings.keys.lastUsed') },
  { key: 'expires_at', label: t('ops.settings.keys.expires'), defaultHidden: true },
])
const state = (k: ApiKey) => (k.revoked_at ? 'revoked' : k.expires_at && new Date(k.expires_at).getTime() < Date.now() ? 'expired' : 'active')
const stateCls = {
  active: 'bg-success/12 text-success ring-success/25',
  expired: 'bg-warning/15 text-warning-foreground ring-warning/30 dark:text-warning',
  revoked: 'bg-muted text-muted-foreground ring-border',
}
const keyUrl = (k: ApiKey) => (props.base && k.access_code ? `${props.base}${k.access_code}/` : '')
async function copy(text: string) {
  await navigator.clipboard.writeText(text)
  toast.success(t('common.copied'))
}
const empty = computed(() => !search.value && q.data.value?.meta.total === 0)
</script>

<template>
  <QueryError v-if="q.error.value" :error="q.error.value" @retry="q.refetch()" />
  <p v-else-if="empty" class="rounded-lg border border-dashed px-3 py-6 text-center text-sm text-muted-foreground">{{ t('ops.settings.keys.emptyTitle') }}</p>
  <DataTable
    v-else
    v-model:page="page"
    v-model:per-page="perPage"
    v-model:sort="sort"
    v-model:search="search"
    :columns="columns"
    :rows="q.data.value?.data ?? []"
    row-key="id"
    :total="q.data.value?.meta.total ?? 0"
    :loading="q.isFetching.value"
    :storage-key="`api-keys-${kind}`"
    :label="t(`ops.settings.keys.kinds.${kind}`)"
  >
    <template #cell-state="{ row }">
      <span :class="['rounded-full px-2 py-0.5 text-xs font-medium ring-1 ring-inset', stateCls[state(row)]]">{{ t(`ops.settings.keys.states.${state(row)}`) }}</span>
    </template>
    <template #cell-prefix="{ row }"><span class="font-mono text-xs">{{ row.kind === 'legacy' ? `${row.prefix}…` : `bsk_${row.prefix}` }}</span></template>
    <template #cell-url="{ row }">
      <span v-if="keyUrl(row)" class="inline-flex max-w-full items-center gap-1">
        <span class="truncate font-mono text-xs">{{ keyUrl(row) }}</span>
        <Button variant="ghost" size="icon-sm" :aria-label="t('ops.settings.keys.copyUrl', { name: row.name })" @click="copy(keyUrl(row))"><Copy /></Button>
      </span>
    </template>
    <template #cell-owner="{ row }">{{ row.owner.username }}</template>
    <template #cell-scopes="{ row }">
      <span :title="row.scopes.join(', ')">{{ t('ops.settings.keys.scopeCount', { count: row.scopes.length }, row.scopes.length) }}</span>
      <ShieldAlert v-if="row.require_signature" class="ml-1 inline size-3.5 text-muted-foreground" :aria-label="t('ops.settings.keys.signed')" />
    </template>
    <template #cell-last_used_at="{ row }">
      <span v-if="row.last_used_at" :title="row.last_used_ip ?? ''">{{ fmt.relative(row.last_used_at) }}</span>
      <span v-else class="text-muted-foreground">{{ t('ops.common.never') }}</span>
    </template>
    <template #cell-expires_at="{ row }">{{ row.expires_at ? fmt.date(row.expires_at) : t('ops.common.never') }}</template>
    <template #actions="{ row }">
      <template v-if="!row.revoked_at">
        <Button variant="ghost" size="sm" :aria-label="t('ops.settings.keys.editFor', { name: row.name })" @click="emit('edit', row)"><Pencil /> {{ t('ops.settings.keys.edit') }}</Button>
        <Button variant="outline" size="sm" :aria-label="t('ops.settings.keys.rotateFor', { name: row.name })" @click="emit('rotate', row)"><RotateCw /> {{ t('ops.settings.keys.rotate') }}</Button>
        <Button v-if="row.kind === 'legacy'" variant="outline" size="sm" :aria-label="t('ops.settings.keys.rotateCodeFor', { name: row.name })" @click="emit('rotateCode', row)"><KeySquare /> {{ t('ops.settings.keys.rotateCode') }}</Button>
      </template>
      <Button variant="ghost" size="sm" class="text-destructive" :aria-label="t('ops.settings.keys.deleteFor', { name: row.name })" @click="emit('remove', row)"><Trash2 /> {{ t('ops.settings.keys.delete') }}</Button>
    </template>
  </DataTable>
</template>
