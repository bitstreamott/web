<script setup lang="ts">
import FingerprintDialog from '@/components/ops/FingerprintDialog.vue'
import {
  Ban,
  CircleCheck,
  CircleOff,
  Download,
  Ellipsis,
  MessageCircle,
  Pencil,
  RotateCw,
  ScrollText,
  Trash2,
  Unplug,
  UserPlus,
  Users,
  Fingerprint,
} from '@lucide/vue'
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/vue-query'
import { refDebounced } from '@vueuse/core'
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { RouterLink, useRoute } from 'vue-router'
import { toast } from 'vue-sonner'
import { authApi } from '@/api/auth'
import { codeMessage } from '@/api/errors'
import { type List, linesApi, packagesApi, usersApi } from '@/api/ops'
import type { Line, LineBulkAction } from '@/api/types'
import DataTable from '@/components/common/DataTable.vue'
import type { Column } from '@/components/common/data-table'
import EmptyState from '@/components/common/EmptyState.vue'
import EntityPicker from '@/components/common/EntityPicker.vue'
import PageHeader from '@/components/common/PageHeader.vue'
import QueryError from '@/components/common/QueryError.vue'
import StatusBadge from '@/components/common/StatusBadge.vue'
import FilterSelect from '@/pages/content/shared/FilterSelect.vue'
import ViewersCount from '@/pages/content/shared/ViewersCount.vue'
import ModuleActions from '@/modules/ModuleActions.vue'
import { modText, moduleSlot } from '@/modules/sdk'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { confirm } from '@/composables/useConfirm'
import { useFormat } from '@/composables/useFormat'
import { useListState } from '@/composables/useListState'
import { daysLeft, lineStatus } from '@/lib/ops'
import { useAuthStore } from '@/stores/auth'
import AccessDialog from './AccessDialog.vue'
import PlaylistDialog from './PlaylistDialog.vue'
import RenewDialog from './RenewDialog.vue'

const { t } = useI18n()
const fmt = useFormat()
const auth = useAuthStore()
const route = useRoute()
const qc = useQueryClient()
const isReseller = computed(() => auth.role === 'reseller')
const admin = computed(() => auth.role === 'admin')
const canLogs = computed(() => ['connections:read', 'stats:read', 'logs:read', 'audit:read'].some((p) => auth.can(p)))
const expiringPage = computed(() => route.name === 'expiring')
const word = (key: string, n = 1) => t(`ops.lines.${isReseller.value ? 'clients' : 'lines'}.${key}`, { count: fmt.number(n) }, n)

const list = useListState({ filters: ['status', 'owner_id', 'package_id', 'within', 'kind', 'live'], sort: '' })
const { status, owner_id: ownerId, package_id: packageId, within, kind, live } = list.filters

const CHIPS = ['', 'online', 'trial', 'expiring', 'expired', 'disabled', 'banned'] as const
const WITHIN = ['1', '3', '7'] as const
const kindOptions = computed(() => (['restreamer', 'client'] as const).map((v) => ({ value: v, label: t(`ops.lines.filterBy.kind.${v}`) })))
const liveOptions = computed(() => (['online', 'offline', 'full'] as const).map((v) => ({ value: v, label: t(`ops.lines.filterBy.live.${v}`) })))

const params = computed(() => {
  const p: Record<string, string | number> = { ...list.params.value }
  delete p.within
  if (expiringPage.value) {
    const days = Number(within.value || 7)
    p.exp_after = new Date().toISOString()
    p.exp_before = new Date(Date.now() + days * 86400_000).toISOString()
    p.sort ||= 'exp_date'
    delete p.status
  }
  return p
})
const debounced = refDebounced(params, 250)
const queryKey = computed(() => ['lines', debounced.value])
const lines = useQuery({
  queryKey,
  queryFn: () => linesApi.list(debounced.value),
  placeholderData: keepPreviousData,
  refetchInterval: 30_000,
  meta: { silent: true },
})
const rows = computed(() => lines.data.value?.data ?? [])
const total = computed(() => lines.data.value?.meta.total ?? 0)

const packages = useQuery({ queryKey: ['packages', 'all'], queryFn: () => packagesApi.list({ per_page: 200 }).then((r) => r.data), staleTime: 60_000, meta: { silent: true } })
const packageName = (id?: number | null) => packages.data.value?.find((p) => p.id === id)?.name
const owners = useQuery({
  queryKey: ['users', 'owners'],
  queryFn: () => usersApi.list({ role: 'reseller', per_page: 200, sort: 'username' }).then((r) => r.data),
  enabled: admin,
  staleTime: 60_000,
  meta: { silent: true },
})

const columns = computed<Column[]>(() => [
  { key: 'id', label: 'ID', sortable: true, mobile: false, class: 'w-16' },
  { key: 'username', label: t('ops.access.username'), sortable: true, mobile: 'title', hideable: false },
  { key: 'status', label: t('ops.lines.status'), mobile: 'badge' },
  ...(admin.value ? [{ key: 'owner', label: t('ops.lines.owner'), mobile: false } as Column] : []),
  { key: 'package_id', label: t('ops.lines.package'), mobile: false },
  { key: 'exp_date', label: t('ops.lines.expires'), sortable: true, mobile: 'meta' },
  { key: 'active_connections', label: t('ops.lines.activeCol'), sortable: true, align: 'right', mobile: 'meta' },
  { key: 'max_connections', label: t('ops.lines.screensCol'), sortable: true, align: 'right', mobile: false },
  { key: 'last_activity_at', label: t('ops.lines.lastSeen'), sortable: true, mobile: false },
  { key: 'reseller_notes', label: t('ops.lines.note'), mobile: false, defaultHidden: true },
  { key: 'created_at', label: t('ops.lines.createdAt'), sortable: true, mobile: false, defaultHidden: true },
  // Columns added by modules (src/modules/sdk.ts, slot table:lines).
  ...moduleSlot('table:lines').map((e) => ({ key: e.key, label: modText(e.module, e.def.header), mobile: false as const, value: e.def.value })),
])

const now = Date.now()
function expiryTone(l: Line) {
  const d = daysLeft(l.exp_date, now)
  if (d === null) return 'text-muted-foreground'
  if (d < 0) return 'text-muted-foreground'
  return d < 3 ? 'font-medium text-destructive' : ''
}

const ownerOptions = computed(() => [
  { value: 'all', label: t('ops.lines.anyOwner') },
  ...(owners.data.value ?? []).map((u) => ({ value: String(u.id), label: u.username })),
])
const packageOptions = computed(() => [
  { value: 'all', label: t('ops.lines.anyPackage') },
  ...(packages.data.value ?? []).map((p) => ({ value: String(p.id), label: p.name })),
])

// Dialogs
const accessLine = ref<Line | null>(null)
const accessOpen = ref(false)
const renewLine = ref<Line | null>(null)
const renewOpen = ref(false)
function openAccess(l: Line) {
  accessLine.value = l
  accessOpen.value = true
}
const playlistOpen = ref(false)
function openPlaylist(l: Line) {
  accessLine.value = l
  playlistOpen.value = true
}
function openRenew(l: Line) {
  renewLine.value = l
  renewOpen.value = true
}

const UNDO: Record<string, 'enable' | 'unban' | undefined> = { disable: 'enable', ban: 'unban' }
// Optimistic enable/disable on the cached page.
const setState = useMutation({
  mutationFn: ({ l, action }: { l: Line; action: 'enable' | 'disable' | 'ban' | 'unban' }) => linesApi.setState(l.id, action),
  onMutate: ({ l, action }) => {
    const key = queryKey.value
    const prev = qc.getQueryData<List<Line>>(key)
    if (prev && (action === 'enable' || action === 'disable'))
      qc.setQueryData<List<Line>>(key, {
        ...prev,
        data: prev.data.map((x) => (x.id === l.id ? { ...x, enabled: action === 'enable', status: action === 'enable' ? 'active' : 'disabled' } : x)),
      })
    return { prev, key }
  },
  onError: (_e, _v, ctx) => ctx?.prev && qc.setQueryData(ctx.key, ctx.prev),
  // Disable and ban are one tap away from a mistake: offer an undo for a few seconds.
  onSuccess: (_r, { l, action }) => {
    const back = UNDO[action]
    toast.success(t(`ops.lines.toast.${action}`, { name: l.username ?? '' }), back ? { action: { label: t('ops.lines.undo'), onClick: () => setState.mutate({ l, action: back }) } } : undefined)
  },
  onSettled: () => qc.invalidateQueries({ queryKey: ['lines'] }),
})
const fp = ref<{ lineId: number; name: string } | null>(null)
const fpOpen = ref(false)
const kill = useMutation({
  mutationFn: (l: Line) => linesApi.kill(l.id),
  onSuccess: (r, l) => {
    toast.success(t('ops.lines.toast.killed', { name: l.username ?? '', count: r.killed }, r.killed))
    void qc.invalidateQueries({ queryKey: ['lines'] })
  },
})
const remove = useMutation({
  mutationFn: (l: Line) => linesApi.remove(l.id),
  onSuccess: (_r, l) => {
    toast.success(t('ops.lines.toast.deleted', { name: l.username ?? '' }))
    void qc.invalidateQueries({ queryKey: ['lines'] })
  },
})
async function askDelete(l: Line) {
  const ok = await confirm({
    title: t('ops.lines.confirmDelete', { name: l.username ?? '' }),
    description: t('ops.lines.confirmDeleteBody'),
    confirmText: word('delete'),
    destructive: true,
  })
  if (ok) remove.mutate(l)
}

// Bulk
const selected = ref<(string | number)[]>([])
const bulk = useMutation({
  mutationFn: ({ action, params }: { action: LineBulkAction; params?: Record<string, unknown> }) =>
    linesApi.bulk(selected.value.map(Number), action, params),
  onSuccess: (r) => {
    if (r.failed.length) toast.warning(t('ops.lines.bulkPartial', { ok: r.succeeded.length, failed: r.failed.length, reason: codeMessage(r.failed[0]?.code) }))
    else toast.success(word('bulkDone', r.succeeded.length))
    selected.value = []
    void qc.invalidateQueries({ queryKey: ['lines'] })
    if (isReseller.value) void authApi.me().then((me) => (auth.user = me))
  },
})
async function runBulk(action: LineBulkAction) {
  const n = selected.value.length
  const needsConfirm: Partial<Record<LineBulkAction, { title: string; body: string; destructive?: boolean }>> = {
    delete: { title: word('bulkDeleteTitle', n), body: t('ops.lines.confirmDeleteBody'), destructive: true },
    disable: { title: word('bulkDisableTitle', n), body: t('ops.lines.bulkDisableBody') },
    renew: { title: word('bulkRenewTitle', n), body: t('ops.lines.bulkRenewBody') },
    kill: { title: word('bulkKillTitle', n), body: t('ops.lines.bulkKillBody') },
  }
  const c = needsConfirm[action]
  if (c && !(await confirm({ title: c.title, description: c.body, confirmText: t(`ops.lines.bulk.${action}`), destructive: c.destructive }))) return
  bulk.mutate({ action, params: action === 'renew' ? { periods: 1 } : undefined })
}

const filtered = computed(() => Boolean(list.search.value || status.value || ownerId.value || packageId.value || kind.value || live.value))
function clearFilters() {
  list.set({ q: undefined, status: undefined, owner_id: undefined, package_id: undefined, page: undefined })
}
const newLinePath = computed(() => (isReseller.value ? '/lines/new' : '/lines/add'))
const chip = (on: boolean) =>
  [
    'inline-flex h-9 shrink-0 items-center rounded-full border px-3 text-sm transition-colors md:h-8 md:text-[13px]',
    on ? 'border-primary bg-primary text-primary-foreground' : 'bg-card text-muted-foreground hover:text-foreground',
  ]
</script>

<template>
  <PageHeader
    :title="expiringPage ? t('navReseller.expiring') : isReseller ? t('navReseller.lines') : t('nav.lines')"
    :description="expiringPage ? t('ops.lines.expiringSubtitle') : undefined"
  >
    <template #actions>
      <Button v-if="auth.can('lines:write')" as-child class="h-10 md:h-8"><RouterLink :to="newLinePath"><UserPlus /> {{ isReseller ? t('navReseller.newLine') : t('ops.lines.newLine') }}</RouterLink></Button>
    </template>
  </PageHeader>

  <!-- Filter chips scroll sideways on phones -->
  <div class="-mx-4 mb-3 flex gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none] md:mx-0 md:px-0" role="group" :aria-label="t('ops.common.filters')">
    <template v-if="expiringPage">
      <button v-for="d in WITHIN" :key="d" type="button" :class="chip((within || '7') === d)" :aria-pressed="(within || '7') === d" @click="within = d === '7' ? '' : d">
        {{ t(`ops.lines.within.${d}`) }}
      </button>
    </template>
    <template v-else>
      <button v-for="c in CHIPS" :key="c" type="button" :class="chip(status === c)" :aria-pressed="status === c" @click="status = c">
        {{ c ? t(`ops.lines.chips.${c}`) : t('ops.common.all') }}
      </button>
    </template>
  </div>

  <QueryError v-if="lines.error.value && !lines.data.value" :error="lines.error.value" @retry="lines.refetch()" />
  <DataTable
    v-else
    v-model:page="list.page.value"
    v-model:per-page="list.perPage.value"
    v-model:sort="list.sort.value"
    v-model:search="list.search.value"
    v-model:selected="selected"
    :columns="columns"
    :rows="rows"
    row-key="id"
    :total="total"
    :loading="lines.isFetching.value && !lines.data.value"
    :refreshing="lines.isPlaceholderData.value"
    selectable
    storage-key="lines"
    :label="isReseller ? t('navReseller.lines') : t('nav.lines')"
    :search-placeholder="t('ops.lines.searchPlaceholder')"
  >
    <template #toolbar>
      <FilterSelect v-model="kind" :label="t('ops.lines.filterBy.kind.label')" :options="kindOptions" />
      <FilterSelect v-model="live" :label="t('ops.lines.filterBy.live.label')" :options="liveOptions" />
      <template v-if="admin">
        <!-- Searchable: the list of owners and plans can be long. -->
        <EntityPicker
          class="w-full sm:w-48"
          :model-value="ownerId || 'all'"
          :options="ownerOptions"
          :aria-label="t('ops.lines.owner')"
          :loading="owners.isPending.value"
          @update:model-value="(v) => (ownerId = v === 'all' ? '' : v)"
        />
        <EntityPicker
          class="w-full sm:w-48"
          :model-value="packageId || 'all'"
          :options="packageOptions"
          :aria-label="t('ops.lines.package')"
          :loading="packages.isPending.value"
          @update:model-value="(v) => (packageId = v === 'all' ? '' : v)"
        />
      </template>
    </template>

    <template #bulk>
      <Button size="sm" variant="outline" @click="runBulk('renew')"><RotateCw /> {{ t('ops.lines.bulk.renew') }}</Button>
      <Button size="sm" variant="outline" @click="runBulk('enable')"><CircleCheck /> {{ t('ops.lines.bulk.enable') }}</Button>
      <Button size="sm" variant="outline" @click="runBulk('disable')"><CircleOff /> {{ t('ops.lines.bulk.disable') }}</Button>
      <Button size="sm" variant="outline" @click="runBulk('kill')"><Unplug /> {{ t('ops.lines.bulk.kill') }}</Button>
      <ModuleActions v-if="admin" table="lines" :ids="selected.map(Number)" />
      <Button size="sm" variant="destructive" @click="runBulk('delete')"><Trash2 /> {{ t('ops.lines.bulk.delete') }}</Button>
    </template>

    <template #cell-id="{ row }"><span class="text-muted-foreground tabular">{{ row.id }}</span></template>
    <template #cell-username="{ row }">
      <RouterLink :to="`/lines/${row.id}`" class="inline-flex items-center gap-2 font-medium hover:underline">
        <span v-if="row.active_connections > 0" class="size-2 shrink-0 rounded-full bg-success" :title="t('ops.lines.online')">
          <span class="sr-only">{{ t('ops.lines.online') }}</span>
        </span>
        <span class="flex min-w-0 flex-col">
          <span class="truncate">{{ row.client_name || row.username }}</span>
          <span v-if="row.client_name" class="text-xs font-normal text-muted-foreground">{{ row.username }}</span>
        </span>
      </RouterLink>
    </template>
    <template #cell-status="{ row }"><StatusBadge :status="lineStatus(row)" icon-only /></template>
    <template #cell-owner="{ row }"><span class="text-muted-foreground">{{ row.owner.username }}</span></template>
    <template #cell-package_id="{ row }">{{ packageName(row.package_id) ?? '-' }}</template>
    <template #cell-exp_date="{ row }">
      <time v-if="row.exp_date" :datetime="row.exp_date" :title="fmt.relative(row.exp_date)" :class="['flex flex-col leading-tight', expiryTone(row)]">
        <span class="tabular">{{ fmt.date(row.exp_date, { dateStyle: 'short' }) }}</span>
        <span class="text-xs tabular opacity-70">{{ fmt.date(row.exp_date, { timeStyle: 'short' }) }}</span>
      </time>
      <span v-else class="text-muted-foreground">{{ t('ops.lines.noExpiry') }}</span>
    </template>
    <template #cell-active_connections="{ row }">
      <span v-if="row.connections_line" class="inline-block max-w-40 truncate align-bottom text-xs text-muted-foreground" :title="t('ops.lines.countsIn', { name: row.connections_line.username })">{{ t('ops.lines.countsIn', { name: row.connections_line.username }) }}</span>
      <ViewersCount v-else :n="row.active_connections" :target="{ kind: 'line', id: row.id, name: row.client_name || row.username || '' }" :label="t('ops.lines.activeCol')" />
    </template>
    <template #cell-max_connections="{ row }"><span class="tabular">{{ row.max_connections ?? 1 }}</span></template>
    <template #cell-last_activity_at="{ row }">
      <span class="text-muted-foreground">{{ row.active_connections > 0 ? t('ops.lines.now') : row.last_activity_at ? fmt.relative(row.last_activity_at) : t('ops.common.never') }}</span>
    </template>
    <template #cell-reseller_notes="{ row }"><span class="block max-w-48 truncate text-muted-foreground">{{ row.reseller_notes }}</span></template>
    <template #cell-created_at="{ row }"><span class="text-muted-foreground">{{ fmt.date(row.created_at) }}</span></template>

    <template #actions="{ row }">
      <div class="flex w-full items-center gap-1.5 md:w-auto md:justify-end">
        <Button variant="outline" size="icon-sm" class="size-10 md:size-7" :aria-label="t('ops.playlist.downloadFor', { name: row.username })" :title="t('ops.playlist.download')" @click="openPlaylist(row)">
          <Download />
        </Button>
        <Button size="sm" class="flex-1 md:flex-none" :aria-label="t('ops.lines.renewFor', { name: row.username })" @click="openRenew(row)">
          <RotateCw /> {{ t('ops.lines.renew') }}
        </Button>
        <DropdownMenu>
          <DropdownMenuTrigger as-child>
            <Button variant="ghost" size="icon-sm" class="size-10 md:size-7" :aria-label="t('ops.common.actionsFor', { name: row.username })"><Ellipsis /></Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" class="w-52">
            <DropdownMenuItem @select="openAccess(row)"><MessageCircle /> {{ t('ops.lines.sendAccess') }}</DropdownMenuItem>
            <DropdownMenuItem as-child><RouterLink :to="`/lines/${row.id}`"><Pencil /> {{ t('ops.common.edit') }}</RouterLink></DropdownMenuItem>
            <DropdownMenuItem v-if="canLogs" as-child><RouterLink :to="`/lines/${row.id}?tab=logs`"><ScrollText /> {{ t('logs.line.open') }}</RouterLink></DropdownMenuItem>
            <DropdownMenuItem :disabled="row.active_connections === 0" @select="kill.mutate(row)"><Unplug /> {{ t('ops.lines.kill') }}</DropdownMenuItem>
            <DropdownMenuItem v-if="admin" :disabled="row.active_connections === 0" @select="fp = { lineId: row.id, name: row.username ?? '' }; fpOpen = true"><Fingerprint /> {{ t('ops.fingerprint.action') }}</DropdownMenuItem>
            <DropdownMenuItem v-if="row.enabled" @select="setState.mutate({ l: row, action: 'disable' })"><CircleOff /> {{ t('ops.lines.disable') }}</DropdownMenuItem>
            <DropdownMenuItem v-else @select="setState.mutate({ l: row, action: 'enable' })"><CircleCheck /> {{ t('ops.lines.enable') }}</DropdownMenuItem>
            <template v-if="admin">
              <DropdownMenuItem v-if="row.banned" @select="setState.mutate({ l: row, action: 'unban' })"><CircleCheck /> {{ t('ops.lines.unban') }}</DropdownMenuItem>
              <DropdownMenuItem v-else @select="setState.mutate({ l: row, action: 'ban' })"><Ban /> {{ t('ops.lines.ban') }}</DropdownMenuItem>
            </template>
            <ModuleActions v-if="admin" table="lines" :row="row" />
            <DropdownMenuSeparator />
            <DropdownMenuItem class="text-destructive" @select="askDelete(row)"><Trash2 /> {{ t('common.delete') }}</DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </template>

    <template #empty>
      <EmptyState v-if="filtered" :icon="Users" :title="word('noMatch')" :description="t('ops.lines.noMatchBody')" class="border-0">
        <Button variant="outline" @click="clearFilters">{{ t('ops.lines.clearFilters') }}</Button>
      </EmptyState>
      <EmptyState v-else-if="expiringPage" :icon="Users" :title="t('ops.lines.noExpiring')" class="border-0" />
      <EmptyState v-else :icon="Users" :title="word('emptyTitle')" :description="word('emptyBody')" class="border-0">
        <Button as-child><RouterLink :to="isReseller ? '/lines/new?type=trial' : newLinePath"><UserPlus /> {{ word('emptyAction') }}</RouterLink></Button>
      </EmptyState>
    </template>
  </DataTable>

  <AccessDialog v-model:open="accessOpen" :line="accessLine" />
  <PlaylistDialog v-model:open="playlistOpen" :line="accessLine" />
  <RenewDialog v-model:open="renewOpen" :line="renewLine" />
  <FingerprintDialog v-model:open="fpOpen" :target="fp" />
</template>
