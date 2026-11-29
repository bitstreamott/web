import { useI18n } from 'vue-i18n'
import * as f from '@/lib/format'

/** Formatters bound to the active locale. Use these in templates, never toFixed() or raw dates. */
export function useFormat() {
  const { locale } = useI18n()
  const l = () => locale.value
  return {
    bytes: (v: number) => f.formatBytes(v, l()),
    bitrate: (bps: number) => f.formatBitrate(bps, l()),
    duration: (seconds: number) => f.formatDuration(seconds, l()),
    number: (v: number, o?: Intl.NumberFormatOptions) => f.formatNumber(v, l(), o),
    compact: (v: number) => f.formatCompact(v, l()),
    percent: (ratio: number, digits?: number) => f.formatPercent(ratio, l(), digits),
    relative: (d: Date | string | number, now?: number) => f.formatRelative(d, l(), now),
    date: (d: Date | string | number, o?: Intl.DateTimeFormatOptions) => f.formatDate(d, l(), o),
    dateTime: (d: Date | string | number) => f.formatDateTime(d, l()),
    country: (code: string) => f.countryName(code, l()),
  }
}
