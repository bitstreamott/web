import { useI18n } from 'vue-i18n'
import type { Package } from '@/api/types'
import { useFormat } from '@/composables/useFormat'
import { parseIsoDuration } from '@/lib/ops'

/** Human words for a package: "1 month", "1 month, 1 screen, 1 credit". Also handy for the lines pages. */
export function usePackageText() {
  const { t } = useI18n()
  const fmt = useFormat()

  function duration(iso: string | null | undefined): string {
    const d = parseIsoDuration(iso)
    const parts = (['years', 'months', 'days', 'hours'] as const)
      .filter((k) => d[k] > 0)
      .map((k) => t(`ops.packages.dur.${k}`, { count: fmt.number(d[k]) }, d[k]))
    return parts.join(' ') || t('ops.packages.dur.days', { count: fmt.number(0) }, 0)
  }
  const credits = (n: number | undefined) => (n ? t('ops.packages.credits', { count: fmt.number(n) }, n) : t('ops.packages.free'))
  const screens = (n: number | undefined) => t('ops.packages.screens', { count: fmt.number(n ?? 1) }, n ?? 1)

  /** Paid variant summary. */
  const official = (p: Pick<Package, 'official_duration' | 'official_credits' | 'max_connections'>) =>
    [duration(p.official_duration), screens(p.max_connections), credits(p.official_credits)].join(', ')
  const trial = (p: Pick<Package, 'trial_duration' | 'trial_credits' | 'max_connections'>) =>
    [duration(p.trial_duration), screens(p.max_connections), credits(p.trial_credits)].join(', ')

  return { duration, credits, screens, official, trial }
}
