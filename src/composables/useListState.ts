import { useLocalStorage } from '@vueuse/core'
import { computed, type WritableComputedRef } from 'vue'
import { useRoute, useRouter, type LocationQueryValue } from 'vue-router'

/** The last sort picked on this list, kept in this browser. */
export function useLastSort(filters: readonly string[] = []) {
  const route = useRoute()
  const all = useLocalStorage<Record<string, string | undefined>>('bs-sort', {})
  // Tabs of one page share the path: the filters tell their lists apart.
  const key = [route.matched.at(-1)?.path ?? route.path, ...filters].join(' ')
  return computed({ get: () => all.value[key], set: (v) => (all.value = { ...all.value, [key]: v }) })
}

/**
 * Page, page size, sort, search and filters for a server-side list, kept in the URL
 * so filters survive reload and links can be shared. The last sort picked on each page is
 * remembered in this browser and used when the URL has none. Pair with DataTable v-models.
 *
 *   const list = useListState({ filters: ['status', 'owner_id'] })
 *   useQuery({ queryKey: ['lines', list.params], queryFn: () => linesApi.list(list.params.value) })
 */
export function useListState<F extends string = never>(opts: { filters?: F[]; perPage?: number; sort?: string } = {}) {
  const route = useRoute()
  const router = useRouter()
  const one = (v: LocationQueryValue | LocationQueryValue[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? undefined

  function set(patch: Record<string, string | number | undefined>) {
    const query = { ...route.query }
    for (const [k, v] of Object.entries(patch)) {
      if (v === undefined || v === '') delete query[k]
      else query[k] = String(v)
    }
    void router.replace({ query })
  }

  function field(key: string, fallback = ''): WritableComputedRef<string> {
    return computed({ get: () => one(route.query[key]) ?? fallback, set: (v) => set({ [key]: v === fallback ? undefined : v, ...(key !== 'page' ? { page: undefined } : {}) }) })
  }
  function num(key: string, fallback: number): WritableComputedRef<number> {
    return computed({
      get: () => Number(one(route.query[key])) || fallback,
      set: (v) => set({ [key]: v === fallback ? undefined : v, ...(key !== 'page' ? { page: undefined } : {}) }),
    })
  }

  const page = num('page', 1)
  const perPage = num('per_page', opts.perPage ?? 50)
  const last = useLastSort(opts.filters)
  const sort = computed({
    get: () => one(route.query.sort) ?? last.value ?? opts.sort ?? '',
    set: (v) => {
      last.value = v
      set({ sort: v, page: undefined })
    },
  })
  const search = field('q')
  const filters = Object.fromEntries((opts.filters ?? []).map((f) => [f, field(f)])) as Record<F, WritableComputedRef<string>>

  const params = computed(() => {
    const p: Record<string, string | number> = { page: page.value, per_page: perPage.value }
    if (sort.value) p.sort = sort.value
    if (search.value) p.q = search.value
    for (const f of opts.filters ?? []) if (filters[f].value) p[f] = filters[f].value
    return p
  })

  return { page, perPage, sort, search, filters, params, set }
}
