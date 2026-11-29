import { computed, type WritableComputedRef } from 'vue'
import { useRoute, useRouter, type LocationQueryValue } from 'vue-router'

/**
 * Page, page size, sort, search and filters for a server-side list, kept in the URL
 * so filters survive reload and links can be shared. Pair with DataTable v-models.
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
  const sort = field('sort', opts.sort ?? '')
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
