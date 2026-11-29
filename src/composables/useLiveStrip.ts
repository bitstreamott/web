import { useStorage } from '@vueuse/core'

/**
 * Whether the live numbers strip under the topbar is shown. One flag per browser,
 * shared by the topbar toggle and the layout (module level so both see the same ref).
 */
export const liveStripOpen = useStorage('bs-live-strip', true)
