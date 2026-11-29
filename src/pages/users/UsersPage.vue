<script setup lang="ts">
import { ChevronRight, Power, PowerOff, Shield, Store, Trash2, UserPlus } from '@lucide/vue'
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/vue-query'
import { refDebounced } from '@vueuse/core'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { RouterLink, useRoute } from 'vue-router'
import { toast } from 'vue-sonner'
import { groupsApi, usersApi, type List } from '@/api/ops'
import type { PanelUser, Role } from '@/api/types'
import DataTable from '@/components/common/DataTable.vue'
import type { Column } from '@/components/common/data-table'
import EmptyState from '@/components/common/EmptyState.vue'
import PageHeader from '@/components/common/PageHeader.vue'
import QueryError from '@/components/common/QueryError.vue'
import StatusBadge from '@/components/common/StatusBadge.vue'
import { Button } from '@/components/ui/button'
import { confirm } from '@/composables/useConfirm'
import { useFormat } from '@/composables/useFormat'
import { useListState } from '@/composables/useListState'
import { useAuthStore } from '@/stores/auth'
import FilterSelect from './FilterSelect.vue'
import { groupName as groupLabel } from '@/lib/ops'

/** Admins, resellers and (for a reseller) sub-resellers. The route name picks the mode. */
const route = useRoute()
const { t } = useI18n()
const fmt = useFormat()
const qc = useQueryClient()
const auth = useAuthStore()

const role = computed<Role>(() => (route.name === 'admins' ? 'admin' : 'reseller'))
const mode = computed(() => (route.name === 'subResellers' ? 'sub' : role.value))
const isAdmin = computed(() => auth.role === 'admin')
const canWrite = computed(() => auth.can('users:write'))

const list = useListState({ filters: ['group_id', 'enabled'] })
const params = refDebounced(list.params, 250)
const key = computed(() => ['ops', 'users', role.value, params.value])
const users = useQuery({
  queryKey: key,
  queryFn: () => usersApi.list({ ...params.value, role: role.value }),
  placeholderData: keepPreviousData,
  meta: { silent: true },
})
const rows = computed(() => users.data.value?.data ?? [])
const filtered = computed(() => Boolean(list.search.value || list.filters.group_id.value || list.filters.enabled.value))

const groups = useQuery({
  queryKey: ['ops', 'groups', 'all'],
  queryFn: () => groupsApi.list({ per_page: 200 }),
  enabled: isAdmin,
  meta: { silent: true },
})
// Same rule as the server's canManageStaff (users.go): an Owner account needs
// the Owner, any other staff account needs every scope of its role ("*" = all).
// UI only; the server refuses on its own.
function canManage(u: PanelUser) {
  if (u.role !== 'admin' || auth.isOwner) return true
  const all = groups.data.value?.data ?? []
  const g = all.find((x) => x.id === u.group_id)
  if (!g) return true
  if (g.builtin === 'owner') return false
  const perms = g.permissions ?? []
  if (perms.includes('*')) return all.find((x) => x.id === auth.user?.group.id)?.permissions?.includes('*') ?? true
  const mine = auth.user?.permissions ?? []
  return perms.every((p) => mine.includes(p))
}
const groupName = (id: number) => groupLabel(groups.data.value?.data.find((g) => g.id === id)?.name ?? '-')
const groupOptions = computed(() =>
  (groups.data.value?.data ?? []).filter((g) => g.role === role.value).map((g) => ({ value: String(g.id), label: groupLabel(g.name) })),
)
const statusOptions = computed(() => [
  { value: 'true', label: t('ops.users.filters.enabled') },
  { value: 'false', label: t('ops.users.filters.disabled') },
])

const columns = computed<Column[]>(() => [
  { key: 'username', label: t('ops.users.cols.username'), sortable: true, hideable: false, mobile: 'title' },
  { key: 'enabled', label: t('ops.users.cols.enabled'), mobile: 'badge' },
  ...(isAdmin.value ? [{ key: 'group_id', label: t(role.value === 'admin' ? 'ops.users.cols.role' : 'ops.users.cols.group') } satisfies Column] : []),
  ...(role.value === 'reseller'
    ? ([
        { key: 'credits', label: t('ops.users.cols.credits'), sortable: true, align: 'right' },
        { key: 'line_count', label: t('ops.users.cols.lines'), sortable: true, align: 'right' },
      ] satisfies Column[])
    : []),
  { key: 'totp_enabled', label: t('ops.users.cols.twoFactor') },
  { key: 'last_login_at', label: t('ops.users.cols.lastLogin'), sortable: true },
  { key: 'created_at', label: t('ops.users.cols.created'), sortable: true, defaultHidden: true },
])

// Optimistic on/off: flip the row now, roll back if the server says no.
const toggle = useMutation({
  mutationFn: (u: PanelUser) => usersApi.update(u.id, { enabled: !u.enabled }),
  onMutate: async (u) => {
    await qc.cancelQueries({ queryKey: key.value })
    const prev = qc.getQueryData<List<PanelUser>>(key.value)
    if (prev) qc.setQueryData(key.value, { ...prev, data: prev.data.map((r) => (r.id === u.id ? { ...r, enabled: !u.enabled } : r)) })
    return { prev }
  },
  onError: (_e, _u, ctx) => ctx?.prev && qc.setQueryData(key.value, ctx.prev),
  onSuccess: (u) => toast.success(t(u.enabled ? 'ops.users.toast.enabled' : 'ops.users.toast.disabled', { name: u.username })),
  onSettled: () => qc.invalidateQueries({ queryKey: ['ops', 'users'] }),
})
async function onToggle(u: PanelUser) {
  if (
    u.enabled &&
    !(await confirm({
      title: t('ops.users.confirmDisable.title', { name: u.username }),
      description: t('ops.users.confirmDisable.body'),
      confirmText: t('ops.users.confirmDisable.action'),
      destructive: true,
    }))
  )
    return
  toggle.mutate(u)
}

const remove = useMutation({
  mutationFn: (u: PanelUser) => usersApi.remove(u.id),
  onSuccess: (_r, u) => {
    toast.success(t('ops.users.toast.deleted', { name: u.username }))
    void qc.invalidateQueries({ queryKey: ['ops', 'users'] })
  },
})
async function onDelete(u: PanelUser) {
  if (
    await confirm({
      title: t('ops.users.confirmDelete.title', { name: u.username }),
      description: t('ops.users.confirmDelete.body'),
      confirmText: t('ops.users.confirmDelete.action'),
      destructive: true,
    })
  )
    remove.mutate(u)
}
</script>

<template>
  <PageHeader :title="t(`ops.users.title.${mode}`)" :description="t(`ops.users.subtitle.${mode}`)">
    <template #actions>
      <Button v-if="canWrite" as-child class="h-10 md:h-8"><RouterLink :to="{ name: 'userCreate', query: { role } }"><UserPlus /> {{ t(`ops.users.new.${role}`) }}</RouterLink></Button>
    </template>
  </PageHeader>

  <QueryError v-if="users.isError.value && !users.data.value" :error="users.error.value" @retry="users.refetch()" />
  <DataTable
    v-else
    v-model:page="list.page.value"
    v-model:per-page="list.perPage.value"
    v-model:sort="list.sort.value"
    v-model:search="list.search.value"
    :columns="columns"
    :rows="rows"
    row-key="id"
    :total="users.data.value?.meta.total ?? 0"
    :loading="users.isFetching.value"
    :label="t(`ops.users.title.${mode}`)"
    :storage-key="`users-${role}`"
    :search-placeholder="t('ops.users.searchPlaceholder')"
  >
    <template #toolbar>
      <FilterSelect
        v-if="isAdmin && (role === 'admin' ? groupOptions.length > 0 : groupOptions.length > 1)"
        v-model="list.filters.group_id.value"
        :label="t(role === 'admin' ? 'ops.users.filters.role' : 'ops.users.filters.group')"
        :options="groupOptions"
      />
      <FilterSelect v-model="list.filters.enabled.value" :label="t('ops.users.filters.status')" :options="statusOptions" />
    </template>

    <template #cell-username="{ row }">
      <RouterLink :to="`/users/${row.id}`" class="inline-flex items-center gap-1.5 font-medium hover:underline">
        <Shield v-if="row.role === 'admin'" class="size-3.5 text-muted-foreground" aria-hidden="true" />
        {{ row.username }}
      </RouterLink>
      <p v-if="row.email" class="truncate text-xs font-normal text-muted-foreground">{{ row.email }}</p>
    </template>
    <template #cell-enabled="{ row }"><StatusBadge :status="row.enabled ? 'active' : 'disabled'" size="sm" /></template>
    <template #cell-group_id="{ row }">{{ groupName(row.group_id) }}</template>
    <template #cell-credits="{ row }">{{ fmt.number(row.credits) }}</template>
    <template #cell-line_count="{ row }">{{ fmt.number(row.line_count) }}</template>
    <template #cell-totp_enabled="{ row }">
      <span :class="row.totp_enabled ? 'text-success' : 'text-muted-foreground'">{{ row.totp_enabled ? t('ops.users.twoFactorOn') : t('ops.users.twoFactorOff') }}</span>
    </template>
    <template #cell-last_login_at="{ row }">
      <time v-if="row.last_login_at" :datetime="row.last_login_at" :title="fmt.dateTime(row.last_login_at)">{{ fmt.relative(row.last_login_at) }}</time>
      <span v-else class="text-muted-foreground">{{ t('ops.common.never') }}</span>
    </template>
    <template #cell-created_at="{ row }">{{ fmt.date(row.created_at) }}</template>

    <template #actions="{ row }">
      <div class="flex items-center justify-end gap-1">
        <Button
          v-if="canWrite && row.id !== auth.user?.id && canManage(row)"
          variant="ghost"
          size="icon"
          class="size-10 md:size-8"
          :aria-label="t('ops.users.actions.toggleFor', { name: row.username })"
          :title="row.enabled ? t('ops.users.actions.disable') : t('ops.users.actions.enable')"
          @click="onToggle(row)"
        >
          <PowerOff v-if="row.enabled" /><Power v-else />
        </Button>
        <Button
          v-if="canWrite && row.id !== auth.user?.id && canManage(row)"
          variant="ghost"
          size="icon"
          class="size-10 text-destructive md:size-8"
          :aria-label="t('ops.users.actions.deleteFor', { name: row.username })"
          :title="t('ops.users.actions.delete')"
          @click="onDelete(row)"
        >
          <Trash2 />
        </Button>
        <Button variant="outline" size="sm" class="h-10 md:h-7" as-child>
          <RouterLink :to="`/users/${row.id}`" :aria-label="t('ops.users.actions.openFor', { name: row.username })">
            {{ t('ops.users.actions.open') }} <ChevronRight />
          </RouterLink>
        </Button>
      </div>
    </template>

    <template #empty>
      <p v-if="filtered">{{ t('ops.users.empty.filtered') }}</p>
      <EmptyState v-else :icon="role === 'admin' ? Shield : Store" :title="t(`ops.users.empty.${mode}.title`)" :description="t(`ops.users.empty.${mode}.body`)" class="border-0">
        <Button v-if="canWrite" as-child><RouterLink :to="{ name: 'userCreate', query: { role } }"><UserPlus /> {{ t(`ops.users.new.${role}`) }}</RouterLink></Button>
      </EmptyState>
    </template>
  </DataTable>

</template>
