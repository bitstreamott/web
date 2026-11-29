<script setup lang="ts">
import { useAuthStore } from '@/stores/auth'
import { Pencil, Plus, ShieldCheck, Trash2, UserCog } from '@lucide/vue'
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/vue-query'
import { refDebounced } from '@vueuse/core'
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { toast } from 'vue-sonner'
import { groupsApi } from '@/api/ops'
import type { UserGroup } from '@/api/types'
import DataTable from '@/components/common/DataTable.vue'
import type { Column } from '@/components/common/data-table'
import EmptyState from '@/components/common/EmptyState.vue'
import PageHeader from '@/components/common/PageHeader.vue'
import QueryError from '@/components/common/QueryError.vue'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { confirm } from '@/composables/useConfirm'
import { useFormat } from '@/composables/useFormat'
import { useListState } from '@/composables/useListState'
import GroupDialog from './GroupDialog.vue'
import { groupName } from '@/lib/ops'

const { t } = useI18n()
const auth = useAuthStore()
const fmt = useFormat()
const qc = useQueryClient()

const list = useListState()
const params = refDebounced(list.params, 250)
const groups = useQuery({
  queryKey: computed(() => ['ops', 'groups', params.value]),
  // Staff roles live on the Roles page; this page is the reseller groups and what they can do.
  queryFn: () => groupsApi.list({ ...params.value, role: 'reseller' }),
  placeholderData: keepPreviousData,
  meta: { silent: true },
})

const columns = computed<Column[]>(() => [
  { key: 'name', label: t('ops.groups.cols.name'), sortable: true, hideable: false, mobile: 'title' },
  { key: 'role', label: t('ops.groups.cols.role'), mobile: 'badge' },
  { key: 'member_count', label: t('ops.groups.cols.members'), align: 'right' },
  { key: 'permissions', label: t('ops.groups.cols.permissions') },
  { key: 'require_2fa', label: t('ops.groups.cols.twoFactor') },
])

const editing = ref<UserGroup | null>(null)
const dialogOpen = ref(false)
function openDialog(g: UserGroup | null) {
  editing.value = g
  dialogOpen.value = true
}

const remove = useMutation({
  mutationFn: (g: UserGroup) => groupsApi.remove(g.id),
  onSuccess: (_r, g) => {
    toast.success(t('ops.groups.toast.deleted', { name: g.name }))
    void qc.invalidateQueries({ queryKey: ['ops', 'groups'] })
  },
})
async function onDelete(g: UserGroup) {
  const ok = await confirm({
    title: t('ops.groups.confirmDelete.title', { name: g.name }),
    description: g.member_count
      ? t('ops.groups.confirmDelete.bodyMembers', { count: fmt.number(g.member_count) }, g.member_count)
      : t('ops.groups.confirmDelete.body'),
    confirmText: t('ops.groups.confirmDelete.action'),
    destructive: true,
  })
  if (ok) remove.mutate(g)
}
</script>

<template>
  <PageHeader :title="t('ops.groups.title')" :description="t('ops.groups.subtitle')">
    <template #actions>
      <Button v-if="auth.can('users:write')" class="h-10 md:h-8" @click="openDialog(null)"><Plus /> {{ t('ops.groups.new') }}</Button>
    </template>
  </PageHeader>

  <QueryError v-if="groups.isError.value && !groups.data.value" :error="groups.error.value" @retry="groups.refetch()" />
  <DataTable
    v-else
    v-model:page="list.page.value"
    v-model:per-page="list.perPage.value"
    v-model:sort="list.sort.value"
    v-model:search="list.search.value"
    :columns="columns"
    :rows="groups.data.value?.data ?? []"
    row-key="id"
    :total="groups.data.value?.meta.total ?? 0"
    :loading="groups.isFetching.value"
    :label="t('ops.groups.label')"
    storage-key="groups"
  >
    <template #cell-name="{ row }">
      <button type="button" class="text-left font-medium hover:underline" @click="openDialog(row)">{{ groupName(row.name) }}</button>
    </template>
    <template #cell-role="{ row }"><Badge variant="outline">{{ t(`roles.${row.role}`) }}</Badge></template>
    <template #cell-member_count="{ row }">{{ fmt.number(row.member_count) }}</template>
    <template #cell-permissions="{ row }">
      <span v-if="row.permissions?.includes('*')" class="font-medium">{{ t('ops.groups.fullAccess') }}</span>
      <span v-else class="text-muted-foreground">{{ t('ops.groups.permCount', { count: fmt.number(row.permissions?.length ?? 0) }, row.permissions?.length ?? 0) }}</span>
    </template>
    <template #cell-require_2fa="{ row }">
      <span v-if="row.require_2fa" class="inline-flex items-center gap-1 text-success"><ShieldCheck class="size-3.5" aria-hidden="true" />{{ t('ops.groups.required') }}</span>
      <span v-else class="text-muted-foreground">{{ t('ops.groups.optional') }}</span>
    </template>
    <template #actions="{ row }">
      <div class="flex items-center justify-end gap-1">
        <Button variant="ghost" size="icon" class="size-10 md:size-8" :aria-label="t('ops.groups.actions.editFor', { name: row.name })" :title="t('ops.groups.actions.edit')" @click="openDialog(row)"><Pencil /></Button>
        <Button
          v-if="!row.permissions?.includes('*')"
          variant="ghost"
          size="icon"
          class="size-10 text-destructive md:size-8"
          :aria-label="t('ops.groups.actions.deleteFor', { name: row.name })"
          :title="t('ops.groups.actions.delete')"
          @click="onDelete(row)"
        >
          <Trash2 />
        </Button>
      </div>
    </template>
    <template #empty>
      <EmptyState :icon="UserCog" :title="t('ops.groups.empty.title')" :description="t('ops.groups.empty.body')" class="border-0">
        <Button @click="openDialog(null)"><Plus /> {{ t('ops.groups.new') }}</Button>
      </EmptyState>
    </template>
  </DataTable>

  <GroupDialog v-model:open="dialogOpen" :group="editing" />
</template>
