import { useMutationObserver } from '@vueuse/core'
import { computed, ref } from 'vue'
import { cssColor } from '@/lib/colors'

/** Resolved theme colors for ECharts. Recomputes when the "dark" class on <html> flips. */
export function useChartTheme() {
  const tick = ref(0)
  useMutationObserver(document.documentElement, () => tick.value++, { attributeFilter: ['class'] })
  return computed(() => {
    void tick.value
    return {
      fg: cssColor('--foreground'),
      muted: cssColor('--muted-foreground'),
      border: cssColor('--border'),
      card: cssColor('--popover'),
      primary: cssColor('--primary'),
      primarySoft: cssColor('--primary', 0.3),
      empty: cssColor('--muted'),
      series: ['--chart-1', '--chart-2', '--chart-3', '--chart-4', '--chart-5'].map((v) => cssColor(v)),
      font: getComputedStyle(document.body).fontFamily,
    }
  })
}
