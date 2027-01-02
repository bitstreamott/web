import { useLastSort } from '@/composables/useListState'
import { type QueryClient, useQuery, useQueryClient } from '@tanstack/vue-query'
import { useEventListener } from '@vueuse/core'
import { computed, ref, type Ref, type WritableComputedRef } from 'vue'
import { useI18n } from 'vue-i18n'
import { onBeforeRouteLeave, useRoute, useRouter } from 'vue-router'
import { toast } from 'vue-sonner'
import { bouquetsApi, categoriesApi, nodesApi, sourceAccountsApi } from '@/api/content'
import { codeMessage } from '@/api/errors'
import { i18n } from '@/i18n'
import type { BulkResult, CategoryKind, Stream, StreamHealth } from '@/api/types'
import type { PickerCreate } from '@/components/common/EntityPicker.vue'
import type { Status } from '@/components/common/StatusBadge.vue'
import { confirm } from '@/composables/useConfirm'

/** Option of a SearchSelect. */
export interface Option {
  value: number
  label: string
  hint?: string
}

/** Query key prefix for everything in the content area. */
export const QK = 'content'

/**
 * List state kept in the URL (page, per_page, sort, q and any filter), so a reload or a shared
 * link shows the same view. Returns writable refs for v-model.
 */
export function useListState<F extends string>(filters: readonly F[] = [], defaults: { sort?: string; perPage?: number } = {}) {
  const route = useRoute()
  const router = useRouter()
  const param = (key: string, fallback = ''): WritableComputedRef<string> =>
    computed({
      get: () => (typeof route.query[key] === 'string' ? (route.query[key]) : fallback),
      set: (v) => {
        const query = { ...route.query, [key]: v === fallback ? undefined : v }
        if (key !== 'page') delete query.page
        void router.replace({ query })
      },
    })
  const pageStr = param('page', '1')
  const perStr = param('per_page', String(defaults.perPage ?? 50))
  const page = computed({ get: () => Number(pageStr.value) || 1, set: (v: number) => (pageStr.value = String(v)) })
  const perPage = computed({ get: () => Number(perStr.value) || 50, set: (v: number) => (perStr.value = String(v)) })
  const last = useLastSort(filters)
  const urlSort = param('sort')
  const sort = computed({
    get: () => urlSort.value || (last.value ?? defaults.sort ?? ''),
    set: (v) => {
      last.value = v
      urlSort.value = v
    },
  })
  const search = param('q')
  const filter = Object.fromEntries(filters.map((f) => [f, param(f)])) as Record<F, WritableComputedRef<string>>
  const params = computed(() => {
    const p: Record<string, string | number | undefined> = {
      page: page.value,
      per_page: perPage.value,
      sort: sort.value || undefined,
      q: search.value || undefined,
    }
    for (const f of filters) p[f] = filter[f].value || undefined
    return p
  })
  return { page, perPage, sort, search, filter, params }
}

/** Stream health as one of the app status words. The reason line explains yellow and red. */
export function healthStatus(s: Pick<Stream, 'enabled'> & { on_demand?: boolean; health: StreamHealth }): Status {
  if (s.enabled === false) return 'disabled'
  return stateStatus(s.health.state, s.on_demand)
}

/** One state word to a badge. The header badge and the per node rows both use this, so they agree. */
export function stateStatus(state: string | undefined, onDemand?: boolean): Status {
  switch (state) {
    // On demand and nobody watching: waiting, not broken.
    case 'stopped':
      return onDemand ? 'idle' : 'offline'
    case 'running':
      return 'online'
    // On a backup source: still playing, but someone should look (amber).
    case 'fallback':
      return 'backup'
    case 'offline_video':
      return 'offline_video'
    case 'starting':
      return 'starting'
    case 'idle':
      return 'idle'
    case 'error':
    case 'frozen':
      return 'error'
    default:
      return 'offline'
  }
}

/** Translated reason for a non-green state. The server's health.reason is English, so it is not shown. */
export function healthReason(h: StreamHealth): string | undefined {
  const { t, te } = i18n.global
  return h.state && te(`content.health.${h.state}`) ? t(`content.health.${h.state}`) : undefined
}

/** Toast for a /bulk result: what worked and what did not. */
export function bulkToast(r: BulkResult, t: ReturnType<typeof useI18n>['t']) {
  if (r.failed.length === 0) toast.success(t('content.bulk.done', { count: r.succeeded.length }, r.succeeded.length))
  else
    toast.warning(t('content.bulk.partial', { ok: r.succeeded.length, failed: r.failed.length }), {
      description: r.failed
        .slice(0, 3)
        .map((f) => `#${f.id}: ${codeMessage(f.code)}`)
        .join('\n'),
    })
}

/**
 * Bulk duplicate: one call per id, since there is no bulk endpoint. Copies start disabled and are
 * named "Name (copy)" when the row is on screen (otherwise the server keeps the name).
 * ponytail: sequential calls, fine for a page of rows; add a bulk endpoint if people copy hundreds.
 */
export async function duplicateMany(
  ids: number[],
  names: Map<number, string>,
  dup: (id: number, body: { name?: string }) => Promise<unknown>,
  t: ReturnType<typeof useI18n>['t'],
) {
  const r: BulkResult = { succeeded: [], failed: [] }
  for (const id of ids) {
    const n = names.get(id)
    try {
      await dup(id, n ? { name: t('content.duplicate.copyName', { name: n }).slice(0, 255) } : {})
      r.succeeded.push(id)
    } catch (e) {
      r.failed.push({ id, code: (e as { code?: string }).code ?? 'internal', message: '' })
    }
  }
  bulkToast(r, t)
}

export const useCategories = (kind: Ref<CategoryKind | undefined> | CategoryKind) =>
  useQuery({
    queryKey: computed(() => [QK, 'categories', typeof kind === 'string' ? kind : kind.value]),
    queryFn: () => categoriesApi.all(typeof kind === 'string' ? kind : kind.value),
    staleTime: 60_000,
  })

/** Inline "new category" for an EntityPicker. The kind must match the item being edited. */
/** `adult` is bound to an AdultField in the picker's create-fields slot. */
export function useCategoryCreate(kind: Ref<CategoryKind> | CategoryKind) {
  const qc = useQueryClient()
  const adult = ref(false)
  return {
    permission: 'catalog:write',
    title: i18n.global.t('content.categories.new'),
    adult,
    run: async (name: string) => {
      const c = await categoriesApi.create({ kind: typeof kind === 'string' ? kind : kind.value, name, is_adult: adult.value })
      adult.value = false
      void qc.invalidateQueries({ queryKey: [QK, 'categories'] })
      return { value: String(c.id), label: c.name }
    },
  }
}

/** Inline "new provider account". `maxConnections` is bound to the extra field in the dialog. */
export function useAccountCreate(maxConnections: Ref<number | string>): PickerCreate {
  const qc = useQueryClient()
  return {
    permission: 'streams:write',
    title: i18n.global.t('content.sources.newAccount'),
    run: async (name) => {
      const a = await sourceAccountsApi.create({ name, max_connections: Math.max(0, Math.floor(Number(maxConnections.value) || 0)) })
      void qc.invalidateQueries({ queryKey: [QK, 'source-accounts'] })
      return { value: String(a.id), label: a.name }
    },
  }
}

/** Every bouquet list in the panel (content, lines, packages, mass edit), so a new or changed bouquet shows at once. */
export const invalidateBouquets = (qc: QueryClient) => qc.invalidateQueries({ predicate: (q) => q.queryKey.includes('bouquets') })
export const useBouquets = () => useQuery({ queryKey: [QK, 'bouquets'], queryFn: bouquetsApi.all, staleTime: 60_000, meta: { silent: true } })
export const useNodes = () => useQuery({ queryKey: [QK, 'nodes'], queryFn: nodesApi.all, staleTime: 30_000, meta: { silent: true } })
/** Server names for a node_ids list (movies, series). Empty list: null, meaning any server. */
export function useNodeNames() {
  const nodes = useNodes()
  return (ids?: number[] | null) =>
    ids?.length ? ids.map((id) => nodes.data.value?.find((n) => n.id === id)).map((n, i) => n?.name || n?.hostname || `#${ids[i]}`).join(', ') : null
}
export const useSourceAccounts = () =>
  useQuery({ queryKey: [QK, 'source-accounts'], queryFn: sourceAccountsApi.all, staleTime: 60_000, meta: { silent: true } })

/**
 * Editor plumbing: Ctrl+S (Cmd+S) saves, and leaving with unsaved changes asks first
 * (router navigation and tab close).
 */
export function useEditorGuard(dirty: Ref<boolean>, save: () => unknown) {
  const { t } = useI18n()
  useEventListener(window, 'keydown', (e: KeyboardEvent) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
      e.preventDefault()
      void save()
    }
  })
  useEventListener(window, 'beforeunload', (e: BeforeUnloadEvent) => {
    if (dirty.value) e.preventDefault()
  })
  onBeforeRouteLeave(async () => {
    if (!dirty.value) return true
    return confirm({
      title: t('content.unsaved.title'),
      description: t('content.unsaved.body'),
      confirmText: t('content.unsaved.leave'),
      cancelText: t('content.unsaved.stay'),
      destructive: true,
    })
  })
}

/** "12" -> 12, "" -> null. For optional number inputs. */
export const toNum = (v: unknown): number | null => (v === '' || v === null || v === undefined || Number.isNaN(Number(v)) ? null : Number(v))

/** Returns a copy of arr with the item at `from` moved to `to`. */
export function moveItem<T>(arr: readonly T[], from: number, to: number): T[] {
  const next = [...arr]
  const [it] = next.splice(from, 1)
  if (it !== undefined) next.splice(to, 0, it)
  return next
}
