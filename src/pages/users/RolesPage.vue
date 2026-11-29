<script setup lang="ts">
import { Copy, IdCard, Lock, Pencil, Plus, Trash2 } from '@lucide/vue'
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/vue-query'
import { refDebounced } from '@vueuse/core'
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { toast } from 'vue-sonner'
import { groupsApi, rolesApi } from '@/api/ops'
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
import { groupName } from '@/lib/ops'
import { useAuthStore } from '@/stores/auth'
import RoleDialog from './RoleDialog.vue'

/** Staff roles: what each person on the team can see and do. */
const { t, te } = useI18n()
const fmt = useFormat()
const qc = useQueryClient()
const auth = useAuthStore()
const canWrite = computed(() => auth.can('roles:write'))

const list = useListState()
const params = refDebounced(list.params, 250)
const roles = useQuery({
  queryKey: computed(() => ['ops', 'roles', params.value]),
  queryFn: () => rolesApi.list(params.value),
  placeholderData: keepPreviousData,
  meta: { silent: true },
})
const perms = useQuery({ queryKey: ['ops', 'permissions'], queryFn: groupsApi.permissions, staleTime: Infinity })
const sensitive = computed(() => new Set((perms.data.value ?? []).filter((p) => p.sensitive).map((p) => p.name)))
const hasSensitive = (g: UserGroup) => g.permissions?.includes('*') || (g.permissions ?? []).some((p) => sensitive.value.has(p))
const description = (g: UserGroup) => (g.builtin && te(`ops.roles.builtin.${g.builtin}`) ? t(`ops.roles.builtin.${g.builtin}`) : g.description)

const columns = computed<Column[]>(() => [
  { key: 'name', label: t('ops.roles.cols.name'), sortable: true, hideable: false, mobile: 'title' },
  { key: 'description', label: t('ops.roles.cols.description') },
  { key: 'member_count', label: t('ops.roles.cols.members'), align: 'right' },
  { key: 'permissions', label: t('ops.roles.cols.permissions') },
])

const editing = ref<UserGroup | null>(null)
const dialogOpen = ref(false)
function openDialog(g: UserGroup | null) {
  editing.value = g
  dialogOpen.value = true
}

const invalidate = () => qc.invalidateQueries({ queryKey: ['ops', 'roles'] })
const clone = useMutation({
  mutationFn: (g: UserGroup) => rolesApi.clone(g.id, t('ops.roles.copyName', { name: groupName(g.name) })),
  onSuccess: (g) => {
    toast.success(t('ops.roles.toast.cloned', { name: g.name }))
    void invalidate()
    openDialog(g)
  },
})
const remove = useMutation({
  mutationFn: (g: UserGroup) => rolesApi.remove(g.id),
  onSuccess: (_r, g) => {
    toast.success(t('ops.roles.toast.deleted', { name: g.name }))
    void invalidate()
  },
})
async function onDelete(g: UserGroup) {
  const ok = await confirm({
    title: t('ops.roles.confirmDelete.title', { name: g.name }),
    description: t('ops.roles.confirmDelete.body'),
    confirmText: t('ops.roles.confirmDelete.action'),
    destructive: true,
  })
  if (ok) remove.mutate(g)
}
</script>

<template>
  <PageHeader :title="t('ops.roles.title')" :description="t('ops.roles.subtitle')">
    <template #actions>
      <Button v-if="canWrite" class="h-10 md:h-8" @click="openDialog(null)"><Plus /> {{ t('ops.roles.new') }}</Button>
    </template>
  </PageHeader>

  <QueryError v-if="roles.isError.value && !roles.data.value" :error="roles.error.value" @retry="roles.refetch()" />
  <DataTable
    v-else
    v-model:page="list.page.value"
    v-model:per-page="list.perPage.value"
    v-model:sort="list.sort.value"
    v-model:search="list.search.value"
    :columns="columns"
    :rows="roles.data.value?.data ?? []"
    row-key="id"
    :total="roles.data.value?.meta.total ?? 0"
    :loading="roles.isFetching.value"
    :label="t('ops.roles.title')"
    storage-key="roles"
  >
    <template #cell-name="{ row }">
      <button type="button" class="inline-flex items-center gap-1.5 text-left font-medium hover:underline" @click="openDialog(row)">
        <Lock v-if="row.builtin === 'owner'" class="size-3.5 text-muted-foreground" aria-hidden="true" />
        {{ groupName(row.name) }}
      </button>
      <Badge v-if="row.builtin" variant="outline" class="ml-2">{{ t('ops.roles.builtinBadge') }}</Badge>
    </template>
    <template #cell-description="{ row }"><span class="text-muted-foreground">{{ description(row) }}</span></template>
    <template #cell-member_count="{ row }">{{ fmt.number(row.member_count) }}</template>
    <template #cell-permissions="{ row }">
      <span v-if="row.permissions?.includes('*')" class="font-medium">{{ t('ops.groups.fullAccess') }}</span>
      <span v-else class="text-muted-foreground">{{ t('ops.groups.permCount', { count: fmt.number(row.permissions?.length ?? 0) }, row.permissions?.length ?? 0) }}</span>
      <Badge v-if="hasSensitive(row)" variant="destructive" class="ml-2">{{ t('ops.roles.sensitive') }}</Badge>
    </template>
    <template #actions="{ row }">
      <div class="flex items-center justify-end gap-1">
        <Button variant="ghost" size="icon" class="size-10 md:size-8" :aria-label="t('ops.roles.actions.openFor', { name: groupName(row.name) })" :title="t('ops.roles.actions.open')" @click="openDialog(row)"><Pencil /></Button>
        <Button
          v-if="canWrite"
          variant="ghost"
          size="icon"
          class="size-10 md:size-8"
          :aria-label="t('ops.roles.actions.cloneFor', { name: groupName(row.name) })"
          :title="t('ops.roles.actions.clone')"
          :disabled="clone.isPending.value"
          @click="clone.mutate(row)"
        >
          <Copy />
        </Button>
        <Button
          v-if="canWrite && !row.builtin"
          variant="ghost"
          size="icon"
          class="size-10 text-destructive md:size-8"
          :aria-label="t('ops.roles.actions.deleteFor', { name: row.name })"
          :title="t('ops.roles.actions.delete')"
          @click="onDelete(row)"
        >
          <Trash2 />
        </Button>
      </div>
    </template>
    <template #empty>
      <EmptyState :icon="IdCard" :title="t('ops.roles.empty.title')" :description="t('ops.roles.empty.body')" class="border-0" />
    </template>
  </DataTable>

  <RoleDialog v-model:open="dialogOpen" :role="editing" />
</template>
