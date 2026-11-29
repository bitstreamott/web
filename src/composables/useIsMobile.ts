import { useMediaQuery } from '@vueuse/core'

/** Matches the shadcn sidebar breakpoint (768px). */
export function useIsMobile() {
  return useMediaQuery('(max-width: 767px)')
}
