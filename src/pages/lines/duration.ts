import { useI18n } from 'vue-i18n'
import { parseIsoDuration } from '@/lib/ops'

/** "P1M" x 3 -> "3 months", "PT4H" -> "4 hours", "P1Y2M" -> "1 year 2 months". */
export function useDurationLabel() {
  const { t } = useI18n()
  return (iso: string | null | undefined, times = 1) => {
    const d = parseIsoDuration(iso)
    const parts = (
      [
        ['years', d.years],
        ['months', d.months],
        ['days', d.days],
        ['hours', d.hours],
      ] as const
    )
      .filter(([, n]) => n > 0)
      .map(([unit, n]) => t(`ops.duration.${unit}`, { n: n * times }, n * times))
    return parts.join(' ') || t('ops.duration.none')
  }
}
