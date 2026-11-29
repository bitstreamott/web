import { MutationCache, QueryCache, QueryClient } from '@tanstack/vue-query'
import { ApiError } from './client'
import { toastError } from './errors'

/**
 * Errors become toasts by default. Opt out per query or mutation with
 * `meta: { silent: true }` when the page shows the error inline.
 */
export const queryClient = new QueryClient({
  queryCache: new QueryCache({
    onError: (err, query) => {
      if (!query.meta?.silent) toastError(err)
    },
  }),
  mutationCache: new MutationCache({
    onError: (err, _vars, _ctx, mutation) => {
      if (!mutation.meta?.silent) toastError(err)
    },
  }),
  defaultOptions: {
    queries: {
      staleTime: 15_000,
      refetchOnWindowFocus: true,
      retry: (count, err) => !(err instanceof ApiError && err.status >= 400 && err.status < 500) && count < 2,
    },
  },
})
