<script setup lang="ts">
import { KeyRound, Pencil, Plus, RotateCw, ShieldAlert, Trash2 } from '@lucide/vue'
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/vue-query'
import { refDebounced } from '@vueuse/core'
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { toast } from 'vue-sonner'
import { settingsApi } from '@/api/ops'
import type { ApiKey, ApiKeyCreated } from '@/api/types'
import CopyField from '@/components/common/CopyField.vue'
import DataTable from '@/components/common/DataTable.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import QueryError from '@/components/common/QueryError.vue'
import ResponsiveDialog from '@/components/common/ResponsiveDialog.vue'
import type { Column } from '@/components/common/data-table'
import { Button } from '@/components/ui/button'
import { confirm } from '@/composables/useConfirm'
import { useFormat } from '@/composables/useFormat'
import { useListState } from '@/composables/useListState'
import { useAuthStore } from '@/stores/auth'
import ApiKeyDialog from './ApiKeyDialog.vue'

const { t } = useI18n()
const fmt = useFormat()
const auth = useAuthStore()
const qc = useQueryClient()
const list = useListState()
const params = refDebounced(list.params, 300)
const q = useQuery({ queryKey: ['api-keys', params], // Admins see every key, resellers' included (persona-reseller item 12); the server ignores all for others.
  queryFn: () => settingsApi.apiKeys({ ...params.value, all: auth.role === 'admin' ? true : undefined }), placeholderData: keepPreviousData, meta: { silent: true } })
const refresh = () => qc.invalidateQueries({ queryKey: ['api-keys'] })

const columns = computed<Column[]>(() => [
  { key: 'name', label: t('ops.settings.keys.name'), mobile: 'title', hideable: false },
  { key: 'state', label: t('ops.settings.keys.state'), mobile: 'badge' },
  { key: 'prefix', label: t('ops.settings.keys.prefix') },
  { key: 'owner', label: t('ops.settings.keys.owner') },
  { key: 'scopes', label: t('ops.settings.keys.scopes') },
  { key: 'last_used_at', label: t('ops.settings.keys.lastUsed') },
  { key: 'expires_at', label: t('ops.settings.keys.expires'), defaultHidden: true },
])

const state = (k: ApiKey) =>
  k.revoked_at ? 'revoked' : k.expires_at && new Date(k.expires_at).getTime() < Date.now() ? 'expired' : 'active'
const stateCls = {
  active: 'bg-success/12 text-success ring-success/25',
  expired: 'bg-warning/15 text-warning-foreground ring-warning/30 dark:text-warning',
  revoked: 'bg-muted text-muted-foreground ring-border',
}

const createOpen = ref(false)
const editing = ref<ApiKey | null>(null)
const editOpen = computed({ get: () => editing.value !== null, set: (v) => !v && (editing.value = null) })
function onUpdated(k: ApiKey) {
  toast.success(t('ops.settings.keys.updated', { name: k.name }))
  void refresh()
}
const revealed = ref<ApiKeyCreated | null>(null)
const revealOpen = computed({ get: () => revealed.value !== null, set: (v) => !v && (revealed.value = null) })
function onCreated(k: ApiKeyCreated) {
  revealed.value = k
  void refresh()
}

const rotate = useMutation({
  mutationFn: (k: ApiKey) => settingsApi.rotateApiKey(k.id),
  onSuccess: onCreated,
})
async function askRotate(k: ApiKey) {
  const ok = await confirm({
    title: t('ops.settings.keys.rotateTitle', { name: k.name }),
    description: t('ops.settings.keys.rotateBody'),
    confirmText: t('ops.settings.keys.rotate'),
  })
  if (ok) rotate.mutate(k)
}
const remove = useMutation({
  mutationFn: (k: ApiKey) => settingsApi.removeApiKey(k.id),
  onSuccess: (_r, k) => {
    void refresh()
    toast.success(t('ops.settings.keys.deleted', { name: k.name }))
  },
})
async function askRemove(k: ApiKey) {
  const ok = await confirm({
    title: t('ops.settings.keys.deleteTitle', { name: k.name }),
    description: t('ops.settings.keys.deleteBody'),
    confirmText: t('ops.settings.keys.delete'),
    destructive: true,
  })
  if (ok) remove.mutate(k)
}
const empty = computed(() => !list.search.value && q.data.value?.meta.total === 0)
</script>

<template>
  <div class="flex flex-col gap-4">
    <div class="flex flex-wrap items-center justify-between gap-3">
      <p class="max-w-prose text-sm text-muted-foreground">{{ t('ops.settings.keys.intro') }}</p>
      <Button class="h-10 sm:h-8" @click="createOpen = true"><Plus /> {{ t('ops.settings.keys.create') }}</Button>
    </div>

    <QueryError v-if="q.error.value" :error="q.error.value" @retry="q.refetch()" />
    <EmptyState v-else-if="empty" :icon="KeyRound" :title="t('ops.settings.keys.emptyTitle')" :description="t('ops.settings.keys.emptyBody')">
      <Button @click="createOpen = true"><Plus /> {{ t('ops.settings.keys.create') }}</Button>
    </EmptyState>
    <DataTable
      v-else
      v-model:page="list.page.value"
      v-model:per-page="list.perPage.value"
      v-model:sort="list.sort.value"
      v-model:search="list.search.value"
      :columns="columns"
      :rows="q.data.value?.data ?? []"
      row-key="id"
      :total="q.data.value?.meta.total ?? 0"
      :loading="q.isFetching.value"
      storage-key="api-keys"
      :label="t('ops.settings.sections.apiKeys')"
    >
      <template #cell-state="{ row }">
        <span :class="['rounded-full px-2 py-0.5 text-xs font-medium ring-1 ring-inset', stateCls[state(row)]]">{{ t(`ops.settings.keys.states.${state(row)}`) }}</span>
      </template>
      <template #cell-prefix="{ row }"><span class="font-mono text-xs">bsk_{{ row.prefix }}</span></template>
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
          <Button variant="ghost" size="sm" :aria-label="t('ops.settings.keys.editFor', { name: row.name })" @click="editing = row"><Pencil /> {{ t('ops.settings.keys.edit') }}</Button>
          <Button variant="outline" size="sm" :aria-label="t('ops.settings.keys.rotateFor', { name: row.name })" @click="askRotate(row)"><RotateCw /> {{ t('ops.settings.keys.rotate') }}</Button>
        </template>
        <Button variant="ghost" size="sm" class="text-destructive" :aria-label="t('ops.settings.keys.deleteFor', { name: row.name })" @click="askRemove(row)"><Trash2 /> {{ t('ops.settings.keys.delete') }}</Button>
      </template>
    </DataTable>
  </div>

  <ApiKeyDialog v-model:open="createOpen" @created="onCreated" />
  <ApiKeyDialog v-model:open="editOpen" :editing="editing" @updated="onUpdated" />

  <ResponsiveDialog v-model:open="revealOpen" role="alertdialog" :title="t('ops.settings.keys.revealTitle')" :description="t('ops.settings.keys.revealBody')">
    <div v-if="revealed" class="flex flex-col gap-3 pb-2">
      <CopyField :label="revealed.name" :value="revealed.key" mono />
      <p class="rounded-lg bg-warning/15 px-3 py-2 text-[13px]">{{ t('ops.settings.keys.revealWarn') }}</p>
    </div>
    <template #footer>
      <Button size="lg" @click="revealed = null">{{ t('ops.settings.keys.revealDone') }}</Button>
    </template>
  </ResponsiveDialog>
</template>
