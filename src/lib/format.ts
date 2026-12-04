import { BASE } from '@/config/base'
/**
 * Locale-aware formatters. All of them use Intl, so units and separators follow
 * the active locale ("1.234,5 Mbps" in pt-BR, "1,234.5 Mbps" in en).
 * Base 1000 (SI) everywhere: it matches how ISPs and hosts sell bandwidth.
 */

const cache = new Map<string, Intl.NumberFormat>()

function nf(locale: string, opts: Intl.NumberFormatOptions): Intl.NumberFormat {
  const key = locale + JSON.stringify(opts)
  let f = cache.get(key)
  if (!f) {
    f = new Intl.NumberFormat(locale, opts)
    cache.set(key, f)
  }
  return f
}

function scaled(value: number, units: readonly string[]): [number, string] {
  let i = 0
  let v = Math.abs(value)
  while (v >= 1000 && i < units.length - 1) {
    v /= 1000
    i++
  }
  return [Math.sign(value) * v, units[i] as string]
}

const BYTE_UNITS = ['byte', 'kilobyte', 'megabyte', 'gigabyte', 'terabyte', 'petabyte'] as const
const BIT_RATE_UNITS = [
  'bit-per-second',
  'kilobit-per-second',
  'megabit-per-second',
  'gigabit-per-second',
  'terabit-per-second',
] as const

function digits(v: number): number {
  const a = Math.abs(v)
  return a >= 100 || a === Math.trunc(a) ? 0 : a >= 10 ? 1 : 2
}

/** 1532000 -> "1.53 MB" */
export function formatBytes(bytes: number, locale: string): string {
  const [v, unit] = scaled(bytes, BYTE_UNITS)
  return nf(locale, { style: 'unit', unit, unitDisplay: 'short', maximumFractionDigits: digits(v) }).format(v)
}

/** Bits per second. 4200000 -> "4.2 Mb/s" (locale decides the unit label). */
export function formatBitrate(bps: number, locale: string): string {
  const [v, unit] = scaled(bps, BIT_RATE_UNITS)
  return nf(locale, { style: 'unit', unit, unitDisplay: 'short', maximumFractionDigits: digits(v) }).format(v)
}

/** Seconds -> the two largest units, e.g. "3d 4h", "12m 5s", "45s". */
export function formatDuration(totalSeconds: number, locale: string): string {
  const s = Math.max(0, Math.floor(totalSeconds))
  const parts: [number, string][] = [
    [Math.floor(s / 86400), 'day'],
    [Math.floor((s % 86400) / 3600), 'hour'],
    [Math.floor((s % 3600) / 60), 'minute'],
    [s % 60, 'second'],
  ]
  const first = parts.findIndex(([n]) => n > 0)
  if (first === -1) return nf(locale, { style: 'unit', unit: 'second', unitDisplay: 'narrow' }).format(0)
  return parts
    .slice(first, first + 2)
    .filter(([n]) => n > 0)
    .map(([n, unit]) => nf(locale, { style: 'unit', unit, unitDisplay: 'narrow' }).format(n))
    .join(' ')
}

export function formatNumber(value: number, locale: string, opts: Intl.NumberFormatOptions = {}): string {
  return nf(locale, opts).format(value)
}

/** 12345 -> "12K" */
export function formatCompact(value: number, locale: string): string {
  return nf(locale, { notation: 'compact', maximumFractionDigits: 1 }).format(value)
}

/** 0.423 -> "42.3%" */
export function formatPercent(ratio: number, locale: string, fractionDigits = 1): string {
  return nf(locale, { style: 'percent', maximumFractionDigits: fractionDigits }).format(ratio)
}

const RELATIVE_STEPS: [Intl.RelativeTimeFormatUnit, number][] = [
  ['year', 31536000],
  ['month', 2592000],
  ['week', 604800],
  ['day', 86400],
  ['hour', 3600],
  ['minute', 60],
  ['second', 1],
]

/** Date -> "3 days ago" / "in 2 hours" */
export function formatRelative(date: Date | string | number, locale: string, now = Date.now()): string {
  const diff = (new Date(date).getTime() - now) / 1000
  const rtf = new Intl.RelativeTimeFormat(locale, { numeric: 'auto' })
  for (const [unit, secs] of RELATIVE_STEPS) {
    if (Math.abs(diff) >= secs || unit === 'second') return rtf.format(Math.round(diff / secs), unit)
  }
  return rtf.format(0, 'second')
}

export function formatDate(
  date: Date | string | number,
  locale: string,
  opts: Intl.DateTimeFormatOptions = { dateStyle: 'medium' },
): string {
  return new Intl.DateTimeFormat(locale, opts).format(new Date(date))
}

export function formatDateTime(date: Date | string | number, locale: string): string {
  return formatDate(date, locale, { dateStyle: 'medium', timeStyle: 'short' })
}

/** ISO 3166 alpha-2 -> localized country name ("BR" -> "Brasil" in pt-BR). */
export function countryName(code: string, locale: string): string {
  try {
    return new Intl.DisplayNames([locale], { type: 'region' }).of(code.toUpperCase()) ?? code
  } catch {
    return code
  }
}

/** "BR" -> URL of the bundled SVG flag (public/flags). Use CountryFlag.vue in templates. */
export function flagUrl(code: string): string {
  return `${BASE}flags/${code.toLowerCase()}.svg`
}
