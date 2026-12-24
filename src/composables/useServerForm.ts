import { watch } from 'vue'

/**
 * Fills a form with server data: once when it arrives, and again on a refresh (window focus,
 * live updates), but never over unsaved changes. `key` says which item is open: moving to
 * another one always fills. A save must reset the form itself, or it stays "unsaved".
 */
export function useServerForm<T>(data: () => T | null | undefined, dirty: () => boolean, fill: (v: T) => void, key: () => unknown = () => 0) {
  let filled = false
  watch(key, () => (filled = false), { flush: 'sync' })
  watch(
    data,
    (v) => {
      if (v == null || (filled && dirty())) return
      filled = true
      fill(v)
    },
    { immediate: true },
  )
}
