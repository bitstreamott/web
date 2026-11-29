import { useColorMode, usePreferredDark } from '@vueuse/core'

/**
 * Light or dark only, saved in localStorage under bs-theme. An old "auto" choice
 * (follow the OS) is turned once into whatever the OS shows right now.
 */
export function useTheme() {
  const mode = useColorMode({ storageKey: 'bs-theme', disableTransition: true })
  const { store } = mode
  if (store.value === 'auto') mode.value = usePreferredDark().value ? 'dark' : 'light'
  return mode
}

/** Flips between light and dark. */
export function toggleTheme(mode: ReturnType<typeof useTheme>) {
  const { state } = mode
  mode.value = state.value === 'dark' ? 'light' : 'dark'
}
