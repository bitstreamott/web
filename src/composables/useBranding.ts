import { useQuery } from '@tanstack/vue-query'
import { computed } from 'vue'
import { assetUrl, brandingApi } from '@/api/branding'
import { DEMO } from '@/stores/auth'

/** Hue of the built-in theme (src/style.css). The brand moves every tinted token by the difference. */
export const BASE_HUE = 158

/** Degrees from the built-in hue, shortest way round (-180..179). */
export const hueShift = (hue: number) => ((((hue - BASE_HUE) % 360) + 540) % 360) - 180

/** Sets the tone on <html>. The control already wrote it into index.html; this keeps it current after a save. */
export function applyTone(el: HTMLElement, hue: number, chroma: number) {
  el.style.setProperty('--brand-shift', `${hueShift(hue)}deg`)
  el.style.setProperty('--brand-chroma', String(chroma))
}

/** The panel brand of the owner. Demo mode keeps the default brand. */
export function useBranding() {
  const q = useQuery({ queryKey: ['branding'], queryFn: brandingApi.get, enabled: !DEMO, meta: { silent: true } })
  const brand = computed(() => q.data.value)
  const name = computed(() => brand.value?.server_name || 'Bitstream')
  /** True while the panel still carries the Bitstream name: then the Bitstream logo is the right one. */
  const isDefault = computed(() => name.value === 'Bitstream')
  const logo = computed(() => assetUrl(brand.value?.logo_url))
  const mark = computed(() => assetUrl(brand.value?.mark_url))
  const background = computed(() => assetUrl(brand.value?.background_url))
  return { brand, name, isDefault, logo, mark, background }
}
