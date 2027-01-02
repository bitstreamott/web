<script setup lang="ts">
import FingerprintDialog from '@/components/ops/FingerprintDialog.vue'
import {
  ArrowLeftRight,
  CalendarDays,
  CirclePlay,
  CircleStop,
  Clock,
  Copy,
  Cpu,
  EllipsisVertical,
  Eye,
  FolderInput,
  Infinity as Always,
  MonitorPlay,
  MoveUpRight,
  Pencil,
  Plus,
  Power,
  PowerOff,
  RefreshCw,
  RotateCw,
  Server,
  Trash2,
  Tv,
  Upload,
  Zap,
  X,
  Fingerprint,
} from '@lucide/vue'
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/vue-query'
import { computed, ref, watch } from 'vue'
import ViewersCount from '@/pages/content/shared/ViewersCount.vue'
import { useI18n } from 'vue-i18n'
import { RouterLink, useRoute } from 'vue-router'
import { toast } from 'vue-sonner'
import { streamsApi, type Paged } from '@/api/content'
import type { Stream, StreamBulkAction } from '@/api/types'
import DataTable from '@/components/common/DataTable.vue'
import type { Column } from '@/components/common/data-table'
import EmptyState from '@/components/common/EmptyState.vue'
import PageHeader from '@/components/common/PageHeader.vue'
import StatusBadge from '@/components/common/StatusBadge.vue'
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
import { watchChannel } from '@/composables/usePlayer'
import ModuleActions from '@/modules/ModuleActions.vue'
import { useAuthStore } from '@/stores/auth'
import FilterSelect from '../shared/FilterSelect.vue'
import DuplicateDialog from '../shared/DuplicateDialog.vue'
import EpgDialog from './EpgDialog.vue'
import { QK, bulkToast, duplicateMany, healthReason, healthStatus, useCategories, useListState, useNodes } from '../shared/lib'
import PickDialog from '../shared/PickDialog.vue'
import { useNodeStats } from '../shared/uptime'

/** Live channels and radios share this list. The route decides which (nav "streams" or "radio"). */
const route = useRoute()
const fp = ref<{ contentId: number; name: string } | null>(null)
const fpOpen = ref(false)
const kind = computed(() => (route.meta.nav === 'radio' ? 'radio' : 'live'))
const base = computed(() => (kind.value === 'radio' ? '/radio' : '/streams'))
const { t } = useI18n()
// Logo URLs that failed to load: show an X instead of a broken image.
const brokenLogos = ref(new Set<string>())
const fmt = useFormat()
const qc = useQueryClient()

const { page, perPage, sort, search, filter, params } = useListState(['category_id', 'health', 'node_id', 'mode'] as const, { sort: '-id' })
const selected = ref<(string | number)[]>([])

const listKey = computed(() => [QK, 'streams', kind.value, params.value])
const list = useQuery({
  queryKey: listKey,
  queryFn: () =>
    kind.value === 'radio'
      ? streamsApi.radios({ ...params.value, health: undefined, mode: undefined })
      : streamsApi.list(params.value),
  placeholderData: keepPreviousData,
  // Live status. Rows are keyed by id, so a refetch patches values in place without flicker.
  refetchInterval: 7000,
})
const rows = computed(() => list.data.value?.data ?? [])

const categories = useCategories(computed(() => kind.value))
const categoryName = (id?: number | null) => categories.data.value?.find((c) => c.id === id)?.name
const nodes = useNodes()

// Only the rows on screen: a node can carry more channels than one page of this call.
const rowIds = computed(() => rows.value.map((s) => s.id))
const ns = useNodeStats(rowIds)
const { statsOf, onAir } = ns
/** The node whose numbers the row shows: the first one on air, else any. */
const primary = (s: Stream) => statsOf(s.id).find(onAir) ?? statsOf(s.id)[0]

/** Domain only: no port, and never the path or user info, which can hold provider credentials. */
function safeHost(url?: string) {
  try {
    return url ? new URL(url).hostname : ''
  } catch {
    return ''
  }
}
/** Per node: its name and the source it plays (position and host). */
function servers(s: Stream) {
  const total = s.sources?.length ?? 0
  return statsOf(s.id).map((n) => {
    const pos = n.active_source_position
    const host = pos != null ? safeHost(s.sources?.[pos]?.url) : ''
    const source = pos != null ? `${t('content.streams.sourceOf', { n: pos + 1, total })}${host ? ` · ${host}` : ''}` : ''
    // Warm backup: its state and source, when the channel has one.
    const standby = n.standby
      ? `${t(`content.hotStandby.state.${n.standby}`)}${n.standby_source_position != null ? ` · ${t('content.hotStandby.stateSource', { n: n.standby_source_position + 1 })}` : ''}`
      : ''
    return { name: n.node_name, host, pos, source, standby, standbyState: n.standby, title: [[n.node_name, source].filter(Boolean).join(': '), standby].filter(Boolean).join('. ') }
  })
}

const uptime = (s: Stream) => ns.uptime(s.id)
/** On air: the uptime replaces the word, in the same fixed "0h 0m 0s" box as the connections page. */
const statusLabel = (s: Stream) => {
  const st = healthStatus(s)
  return st === 'online' || st === 'backup' ? ns.clock(s.id) : undefined
}
const restarts = (s: Stream) => ns.restarts(s.id)
/** Amber only for a channel that keeps restarting; a backup source alone stays green. */
const manyRestarts = 7
function statusTitle(s: Stream) {
  const parts = [t(`status.${healthStatus(s)}`)]
  if (statusLabel(s)) {
    parts.push(`${t('content.fields.uptime')} ${fmt.duration(uptime(s))}`)
    const n = restarts(s)
    parts.push(t('content.streams.restarts24h', { n }, n))
  }
  const r = healthReason(s.health)
  if (r) parts.push(r)
  return parts.join('. ')
}

/** Mode icons before the name: start policy and engine. */
const modeIcons = (s: Stream) => [
  s.on_demand ? { icon: Clock, label: t('content.fields.onDemand') } : { icon: Always, label: t('content.streams.always') },
  ...(kind.value === 'live'
    ? [{ icon: s.mode === 'llod' || s.mode === 'llod_ffmpeg' ? Zap : s.mode === 'direct' ? MoveUpRight : Cpu, label: t(`content.mode.${s.mode ?? 'ffmpeg'}.name`) }]
    : []),
]

// A 0 bitrate between bursts only means nothing arrived in that sample: keep
// the last real value while the channel is still up, clear it when it stops.
const lastKbps = new Map<number, number>()
function kbps(s: Stream) {
  const v = s.health.bitrate_kbps
  if (v) lastKbps.set(s.id, v)
  else if (!isRunning(s)) lastKbps.delete(s.id)
  return v || lastKbps.get(s.id) || 0
}

/** Signal details: bitrate, fps, speed, codecs and size, "-" when not reported. */
function signal(s: Stream) {
  const n = primary(s)
  const up = n && onAir(n)
  const codecs = [n?.video_codec, n?.audio_codec].filter(Boolean).join(' / ')
  const b = kbps(s)
  return {
    bitrate: b ? fmt.bitrate(b * 1000) : '-',
    fps: up && n.fps ? `${Math.round(n.fps)} fps` : '',
    speed: up && n.speed ? `${n.speed.toFixed(2)}x` : '',
    codecs: up ? codecs : '',
    size: up && n.height ? `${n.height}p` : '',
    sizeFull: up && n.width && n.height ? `${n.width}x${n.height}` : '',
  }
}

// Announce meaningful changes once, not every tick.
const announce = ref('')
const lastState = new Map<number, string>()
watch(rows, (now) => {
  for (const s of now) {
    const prev = lastState.get(s.id)
    const cur = healthStatus(s)
    if (prev && prev !== cur && (cur === 'error' || cur === 'offline')) announce.value = t('content.streams.wentOffline', { name: s.name })
    lastState.set(s.id, cur)
  }
})

// Fits 1280 px with the sidebar open: mode is icons before the name, uptime
// replaces "on air" in a fixed-width status, the source sits under each
// server, and the signal details close the row after the actions.
const columns = computed<Column[]>(() => [
  { key: 'id', label: 'ID', sortable: true, mobile: false, class: 'w-16' },
  { key: 'name', label: t('content.fields.name'), sortable: true, mobile: 'title', hideable: false },
  { key: 'uptime', label: t('content.fields.status'), sortable: kind.value === 'live', mobile: 'badge', hideable: false, class: 'w-32 min-w-32 whitespace-nowrap' },
  { key: 'clients', label: t('content.fields.viewers'), icon: Eye, sortable: true, align: 'right', mobile: 'meta' },
  { key: 'play', label: t('player.watch'), icon: MonitorPlay, mobile: 'meta', class: 'w-px' },
  { key: 'nodes', label: t('content.streams.serversSource'), mobile: 'meta' },
  { key: 'signal', label: t('content.streams.signal'), mobile: 'meta', afterActions: true, class: 'whitespace-nowrap' },
])

const healthOptions = computed(() => [
  { value: 'live', label: t('content.health.live') },
  { value: 'backup', label: t('content.health.backup') },
  { value: 'red', label: t('content.health.red') },
  { value: 'grey', label: t('content.health.grey') },
])
const modeOptions = computed(() => (['ffmpeg', 'llod_ffmpeg', 'llod', 'direct'] as const).map((m) => ({ value: m, label: t(`content.mode.${m}.name`) })))
const categoryOptions = computed(() => (categories.data.value ?? []).map((c) => ({ value: String(c.id), label: c.name })))
const nodeOptions = computed(() => (nodes.data.value ?? []).map((n) => ({ value: String(n.id), label: n.name || n.hostname })))

const hasFilters = computed(() => Boolean(search.value || Object.values(filter).some((f) => f.value)))
const isEmpty = computed(() => list.isSuccess.value && !hasFilters.value && (list.data.value?.meta.total ?? 0) === 0)

/** Optimistic: show "starting" right away for start and restart, roll back on error. */
function patchRows(ids: number[], state: Stream['health']['state']) {
  const prev = qc.getQueryData<Paged<Stream>>(listKey.value)
  if (prev)
    qc.setQueryData<Paged<Stream>>(listKey.value, {
      ...prev,
      data: prev.data.map((s) => (ids.includes(s.id) ? { ...s, health: { ...s.health, state, reason: '' } } : s)),
    })
  return prev
}

const action = useMutation({
  mutationFn: ({ s, op }: { s: Stream; op: 'start' | 'stop' | 'restart' }) => streamsApi[op](s.id),
  onMutate: ({ s, op }) => ({ prev: patchRows([s.id], op === 'stop' ? 'stopped' : 'starting') }),
  onSuccess: (_r, { s, op }) => toast.success(t(`content.streams.toast.${op}`, { name: s.name })),
  onError: (_e, _v, ctx) => ctx?.prev && qc.setQueryData(listKey.value, ctx.prev),
  onSettled: () => qc.invalidateQueries({ queryKey: [QK, 'streams'] }),
})

/** Warm backup ready on some node: the row offers "Switch to backup". */
const standbyOf = (s: Stream) => statsOf(s.id).filter((n) => n.standby === 'ready' || n.standby === 'mismatch')
const switchBackup = useMutation({
  mutationFn: (s: Stream) => streamsApi.switchStandby(s.id, standbyOf(s).map((n) => n.node_id).filter((id): id is number => id != null)),
  onSuccess: (r, s) => {
    const ok = (r.nodes ?? []).some((n) => n.accepted)
    if (ok) toast.success(t('content.hotStandby.switched', { name: s.name }))
    else toast.error(t('content.hotStandby.switchFailed'))
  },
  onSettled: () => qc.invalidateQueries({ queryKey: [QK] }),
})
/** New ffmpeg process on every server that runs one; servers without it have nothing to change. */
const swapFfmpeg = useMutation({
  mutationFn: (s: Stream) => streamsApi.restartFfmpeg(s.id),
  onMutate: (s) => void toast.info(t('content.swap.started', { name: s.name })),
  onSuccess: (r, s) => {
    const all = r.nodes ?? []
    const bad = all.find((n) => !n.accepted && n.code !== 'not_running' && n.code !== 'no_process') ?? (all.some((n) => n.accepted) ? undefined : all[0])
    if (bad) toast.error(t('content.swap.failed', { name: s.name, why: t(`content.scheduledRestart.why.${bad.code ?? 'node_error'}`) }))
    else toast.success(t('content.swap.done', { name: s.name }))
  },
  onSettled: () => qc.invalidateQueries({ queryKey: [QK, 'streams'] }),
})
async function askSwitch(s: Stream) {
  if (standbyOf(s).some((n) => n.standby === 'mismatch')) {
    const go = await confirm({ title: t('content.hotStandby.mismatchTitle'), description: t('content.hotStandby.mismatchBody'), confirmText: t('content.hotStandby.switch') })
    if (!go) return
  }
  switchBackup.mutate(s)
}

const bulk = useMutation({
  mutationFn: (v: { ids: number[]; action: StreamBulkAction; params?: Record<string, unknown> }) => streamsApi.bulk(v.ids, v.action, v.params),
  onSuccess: (r) => {
    bulkToast(r, t)
    selected.value = []
  },
  onSettled: () => qc.invalidateQueries({ queryKey: [QK, 'streams'] }),
})

const ids = () => selected.value.map(Number)
const runBulk = (a: StreamBulkAction, p?: Record<string, unknown>) => bulk.mutate({ ids: ids(), action: a, params: p })

async function bulkStop() {
  const n = selected.value.length
  if (await confirm({ title: t('content.streams.confirmStop', { count: n }, n), description: t('content.streams.confirmStopBody'), confirmText: t('content.actions.stop') }))
    runBulk('stop')
}
async function bulkDelete() {
  const n = selected.value.length
  if (
    await confirm({
      title: t('content.streams.confirmDelete', { count: n }, n),
      description: t('content.streams.confirmDeleteBody'),
      confirmText: t('content.streams.deleteN', { count: n }, n),
      destructive: true,
    })
  )
    runBulk('delete')
}
async function removeOne(s: Stream) {
  if (
    await confirm({
      title: t('content.streams.confirmDeleteOne', { name: s.name }),
      description: t('content.streams.confirmDeleteBody'),
      confirmText: t('content.actions.delete'),
      destructive: true,
    })
  )
    bulk.mutate({ ids: [s.id], action: 'delete' })
}
async function stopOne(s: Stream) {
  if (s.health.clients > 0 && !(await confirm({ title: t('content.streams.confirmStopOne', { name: s.name }), description: t('content.streams.confirmStopViewers', { count: s.health.clients }, s.health.clients), confirmText: t('content.actions.stop') })))
    return
  action.mutate({ s, op: 'stop' })
}

const auth = useAuthStore()
const epgOf = ref<Stream | null>(null)
const epgOpen = ref(false)

const dupItem = ref<Stream | null>(null)
const dupOpen = ref(false)
function openDup(s: Stream) {
  dupItem.value = s
  dupOpen.value = true
}
async function bulkDuplicate() {
  await duplicateMany(ids(), new Map(rows.value.map((s) => [s.id, s.name])), streamsApi.duplicate, t)
  selected.value = []
  void qc.invalidateQueries({ queryKey: [QK, 'streams'] })
}

const pickCategory = ref(false)
const pickNodes = ref(false)
const isRunning = (s: Stream) => ['running', 'fallback', 'starting', 'frozen', 'offline_video'].includes(s.health.state)
</script>

<template>
  <PageHeader :title="t(kind === 'radio' ? 'content.radios.title' : 'content.streams.title')" :description="t(kind === 'radio' ? 'content.radios.subtitle' : 'content.streams.subtitle')">
    <template #actions>
      <Button variant="outline" as-child>
        <RouterLink :to="{ path: '/import', query: { kind: kind } }"><Upload /> {{ t('content.import.cta') }}</RouterLink>
      </Button>
      <Button as-child>
        <RouterLink :to="`${base}/new`"><Plus /> {{ t(kind === 'radio' ? 'content.radios.add' : 'content.streams.add') }}</RouterLink>
      </Button>
    </template>
  </PageHeader>

  <EmptyState v-if="isEmpty" :icon="Tv" :title="t(kind === 'radio' ? 'content.radios.emptyTitle' : 'content.streams.emptyTitle')" :description="t(kind === 'radio' ? 'content.radios.emptyBody' : 'content.streams.emptyBody')">
    <Button as-child><RouterLink :to="`${base}/new`"><Plus /> {{ t(kind === 'radio' ? 'content.radios.add' : 'content.streams.add') }}</RouterLink></Button>
    <Button variant="outline" as-child><RouterLink :to="{ path: '/import', query: { kind } }"><Upload /> {{ t('content.import.cta') }}</RouterLink></Button>
  </EmptyState>

  <DataTable
    v-else
    v-model:page="page"
    v-model:per-page="perPage"
    v-model:sort="sort"
    v-model:search="search"
    v-model:selected="selected"
    :columns="columns"
    :rows="rows"
    row-key="id"
    :total="list.data.value?.meta.total ?? 0"
    :loading="list.isPending.value"
    :refreshing="list.isPlaceholderData.value"
    selectable
    :storage-key="`content-${kind}`"
    :label="t(kind === 'radio' ? 'content.radios.title' : 'content.streams.title')"
    :search-placeholder="t('content.streams.searchSourcePlaceholder')"
  >
    <template #filters>
      <FilterSelect v-model="filter.category_id.value" :label="t('content.fields.category')" :options="categoryOptions" />
      <FilterSelect v-if="kind === 'live'" v-model="filter.health.value" :label="t('content.fields.status')" :options="healthOptions" />
      <FilterSelect v-if="nodeOptions.length" v-model="filter.node_id.value" :label="t('content.fields.node')" :options="nodeOptions" />
      <FilterSelect v-if="kind === 'live'" v-model="filter.mode.value" :label="t('content.fields.mode')" :options="modeOptions" />
      <Button v-if="Object.values(filter).some((f) => f.value)" variant="ghost" size="sm" @click="Object.values(filter).forEach((f) => (f.value = ''))">
        {{ t('content.filters.clear') }}
      </Button>
    </template>

    <template #bulk>
      <Button variant="outline" size="sm" @click="runBulk('start')"><CirclePlay /> {{ t('content.actions.start') }}</Button>
      <Button variant="outline" size="sm" @click="bulkStop"><CircleStop /> {{ t('content.actions.stop') }}</Button>
      <Button variant="outline" size="sm" @click="runBulk('restart')"><RotateCw /> {{ t('content.actions.restart') }}</Button>
      <ModuleActions table="streams" :ids="selected.map(Number)" />
      <DropdownMenu>
        <DropdownMenuTrigger as-child>
          <Button variant="outline" size="sm"><EllipsisVertical /> {{ t('common.more') }}</Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start">
          <DropdownMenuItem @select="runBulk('enable')"><Power /> {{ t('content.actions.enable') }}</DropdownMenuItem>
          <DropdownMenuItem @select="runBulk('disable')"><PowerOff /> {{ t('content.actions.disable') }}</DropdownMenuItem>
          <DropdownMenuItem @select="pickCategory = true"><FolderInput /> {{ t('content.actions.moveCategory') }}</DropdownMenuItem>
          <DropdownMenuItem @select="pickNodes = true"><Server /> {{ t('content.actions.assignNodes') }}</DropdownMenuItem>
          <DropdownMenuItem @select="bulkDuplicate"><Copy /> {{ t('content.actions.duplicate') }}</DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem variant="destructive" @select="bulkDelete"><Trash2 /> {{ t('content.actions.delete') }}</DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </template>

    <template #cell-name="{ row }">
      <div class="flex min-w-0 items-center gap-2">
        <span class="flex shrink-0 flex-col gap-0.5 text-muted-foreground">
          <span v-for="m in modeIcons(row)" :key="m.label" role="img" :aria-label="m.label" :title="m.label" class="grid size-4 place-items-center">
            <component :is="m.icon" class="size-3.5" aria-hidden="true" />
          </span>
        </span>
        <RouterLink :to="`${base}/${row.id}`" class="group flex min-w-0 items-center gap-2.5 rounded-md focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none">
          <span class="grid size-8 shrink-0 place-items-center overflow-hidden rounded-md border bg-muted">
            <img
              v-if="row.logo_url && !brokenLogos.has(row.logo_url)"
              :src="row.logo_url"
              alt=""
              class="size-full object-contain"
              loading="lazy"
              @error="brokenLogos.add(row.logo_url)"
            />
            <!-- The logo URL is set but did not load. -->
            <X v-else-if="row.logo_url" class="size-4 text-destructive" aria-hidden="true" />
            <Tv v-else class="size-4 text-muted-foreground" aria-hidden="true" />
          </span>
          <span class="max-w-36 min-w-0 2xl:max-w-64" :title="row.name">
            <span class="block truncate font-medium group-hover:underline">{{ row.name }}</span>
            <span v-if="categoryName(row.category_id)" class="block truncate text-xs text-muted-foreground">{{ categoryName(row.category_id) }}</span>
          </span>
        </RouterLink>
      </div>
    </template>
    <template #cell-id="{ row }"><span class="text-muted-foreground tabular">{{ row.id }}</span></template>
    <template #cell-uptime="{ row }">
      <span
        v-if="statusLabel(row)"
        :title="statusTitle(row)"
        :class="[
          'inline-block w-[5.75rem] rounded-md border px-1 py-0.5 text-center font-mono text-[11px] font-medium whitespace-nowrap tabular-nums',
          restarts(row) > manyRestarts ? 'border-warning/30 bg-warning/15 text-warning-foreground dark:text-warning' : 'border-success/25 bg-success/12 text-success',
        ]"
      >
        <span aria-hidden="true">{{ statusLabel(row) }}</span>
        <span class="sr-only">{{ statusTitle(row) }}</span>
      </span>
      <StatusBadge v-else :status="healthStatus(row)" :reason="healthReason(row.health)" compact :title="statusTitle(row)" />
    </template>
    <template #cell-clients="{ row }">
      <ViewersCount :n="row.health.clients ?? 0" :target="{ kind, id: row.id, name: row.name }" />
    </template>
    <template #cell-play="{ row }">
      <Button
        v-if="row.mode !== 'direct'"
        variant="ghost"
        size="icon-sm"
        class="-ml-1.5 text-muted-foreground max-md:size-10"
        :disabled="row.enabled === false"
        :title="t('player.watch')"
        :aria-label="t('player.watchName', { name: row.name })"
        @click="watchChannel({ id: row.id, name: row.name })"
      >
        <MonitorPlay />
      </Button>
    </template>
    <template #cell-nodes="{ row }">
      <ul v-if="servers(row).length" class="flex flex-col gap-1">
        <li v-for="n in servers(row).slice(0, 2)" :key="n.name" class="max-w-40 min-w-0 2xl:max-w-56" :title="n.title">
          <span class="block truncate text-sm">{{ n.name }}</span>
          <span v-if="n.source" :class="['block truncate font-mono text-xs', (n.pos ?? 0) > 0 ? 'text-warning-foreground dark:text-warning' : 'text-muted-foreground']">{{ n.source }}</span>
          <span
            v-if="n.standby"
            :class="[
              'block truncate text-xs',
              n.standbyState === 'ready' ? 'text-success' : n.standbyState === 'starting' ? 'text-muted-foreground' : 'text-warning-foreground dark:text-warning',
            ]"
          >{{ n.standby }}</span>
        </li>
        <li v-if="servers(row).length > 2" class="text-xs text-muted-foreground" :title="servers(row).slice(2).map((n) => n.title).join(', ')">+{{ servers(row).length - 2 }}</li>
      </ul>
      <span v-else class="text-muted-foreground">-</span>
    </template>
    <template #cell-signal="{ row }">
      <span v-if="signal(row).bitrate === '-' && !signal(row).fps && !signal(row).codecs" class="text-muted-foreground" :title="t('content.streams.noStats')">-</span>
      <span v-else class="flex flex-col text-xs leading-5 tabular" :title="[signal(row).sizeFull, signal(row).codecs].filter(Boolean).join(' · ') || undefined">
        <span class="flex gap-2">
          <span class="font-medium">{{ signal(row).bitrate }}</span>
          <span class="text-muted-foreground">{{ signal(row).fps || '-' }}</span>
          <span class="text-muted-foreground">{{ signal(row).speed || '-' }}</span>
        </span>
        <span class="flex gap-2 text-muted-foreground">
          <span>{{ signal(row).codecs || '-' }}</span>
          <span>{{ signal(row).size || '-' }}</span>
        </span>
      </span>
    </template>

    <template #actions="{ row }">
      <Button
        v-if="isRunning(row)"
        variant="ghost"
        size="icon"
        class="max-md:size-10 max-md:w-auto max-md:px-3"
        :aria-label="t('content.streams.stopName', { name: row.name })"
        @click="stopOne(row)"
      >
        <CircleStop /><span class="md:sr-only">{{ t('content.actions.stop') }}</span>
      </Button>
      <Button
        v-else
        variant="ghost"
        size="icon"
        class="max-md:size-10 max-md:w-auto max-md:px-3"
        :disabled="row.enabled === false"
        :aria-label="t('content.streams.startName', { name: row.name })"
        @click="action.mutate({ s: row, op: 'start' })"
      >
        <CirclePlay /><span class="md:sr-only">{{ t('content.actions.start') }}</span>
      </Button>
      <Button
        variant="ghost"
        size="icon"
        class="max-md:size-10 max-md:w-auto max-md:px-3"
        :disabled="row.enabled === false"
        :aria-label="t('content.streams.restartName', { name: row.name })"
        @click="action.mutate({ s: row, op: 'restart' })"
      >
        <RotateCw /><span class="md:sr-only">{{ t('content.actions.restart') }}</span>
      </Button>
      <DropdownMenu>
        <DropdownMenuTrigger as-child>
          <Button variant="ghost" size="icon" class="max-md:size-10" :aria-label="t('content.actions.moreFor', { name: row.name })"><EllipsisVertical /></Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem as-child><RouterLink :to="`${base}/${row.id}`"><Pencil /> {{ t('content.actions.edit') }}</RouterLink></DropdownMenuItem>
          <DropdownMenuItem v-if="standbyOf(row).length" @select="askSwitch(row)"><ArrowLeftRight /> {{ t('content.hotStandby.switch') }}</DropdownMenuItem>
          <DropdownMenuItem v-if="row.enabled !== false && row.mode !== 'llod' && row.mode !== 'direct'" class="whitespace-nowrap" @select="swapFfmpeg.mutate(row)"><RefreshCw /> {{ t('content.swap.action') }}</DropdownMenuItem>
          <DropdownMenuItem v-if="kind === 'live' && auth.can('epg:read')" class="whitespace-nowrap" @select="epgOf = row; epgOpen = true"><CalendarDays /> {{ t('player.epg.action') }}</DropdownMenuItem>
          <DropdownMenuItem @select="openDup(row)"><Copy /> {{ t('content.actions.duplicate') }}</DropdownMenuItem>
          <DropdownMenuItem v-if="kind === 'live'" @select="fp = { contentId: row.id, name: row.name }; fpOpen = true"><Fingerprint /> {{ t('ops.fingerprint.action') }}</DropdownMenuItem>
          <DropdownMenuItem v-if="row.enabled !== false" @select="bulk.mutate({ ids: [row.id], action: 'disable' })"><PowerOff /> {{ t('content.actions.disable') }}</DropdownMenuItem>
          <DropdownMenuItem v-else @select="bulk.mutate({ ids: [row.id], action: 'enable' })"><Power /> {{ t('content.actions.enable') }}</DropdownMenuItem>
          <ModuleActions table="streams" :row="row" />
          <DropdownMenuSeparator />
          <DropdownMenuItem variant="destructive" @select="removeOne(row)"><Trash2 /> {{ t('content.actions.delete') }}</DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </template>
  </DataTable>
  <span class="sr-only" aria-live="polite">{{ announce }}</span>
  <EpgDialog v-model:open="epgOpen" :stream="epgOf" />
  <DuplicateDialog v-model:open="dupOpen" kind="stream" :item="dupItem" />

  <PickDialog
    v-model:open="pickCategory"
    :title="t('content.actions.moveCategory')"
    :description="t('content.bulk.forSelected', { count: selected.length }, selected.length)"
    :options="(categories.data.value ?? []).map((c) => ({ value: c.id, label: c.name }))"
    :confirm-text="t('content.actions.move')"
    :empty-text="t('content.categories.noneYet')"
    @confirm="(v) => runBulk('set_category', { category_id: v[0] })"
  />
  <PickDialog
    v-model:open="pickNodes"
    multiple
    :title="t('content.actions.assignNodes')"
    :description="t('content.bulk.assignNodesBody')"
    :options="(nodes.data.value ?? []).map((n) => ({ value: n.id, label: n.name || n.hostname, hint: t(`content.nodeStatus.${n.status}`) }))"
    :confirm-text="t('content.actions.assign')"
    :empty-text="t('content.nodes.none')"
    @confirm="(v) => runBulk('assign_nodes', { node_ids: v })"
  />
  <FingerprintDialog v-model:open="fpOpen" :target="fp" />
</template>
