import { useLocalStorage } from '@vueuse/core'

/** "Hide IPs" for screen sharing, remembered per browser and shared by every page that lists IPs. Default: shown. */
export function useHideIps() {
  return useLocalStorage('bs.hideIps', false)
}
