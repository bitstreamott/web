/** Small pure helpers shared by the operations pages. */
import type { Line } from '@/api/types'
import { i18n } from '@/i18n'
import type { Status } from '@/components/common/StatusBadge.vue'

/** Line status from the API, mapped to the app status dictionary. Trials show as Trial while active. */
export function lineStatus(l: Pick<Line, 'status' | 'is_trial'>): Status {
  if (l.status === 'banned') return 'blocked'
  if (l.status === 'active' && l.is_trial) return 'trial'
  return l.status
}

/** Days until a date (negative when past). null for no date. */
export function daysLeft(date: string | null | undefined, now = Date.now()): number | null {
  if (!date) return null
  return (new Date(date).getTime() - now) / 86400_000
}

export interface IsoDuration {
  years: number
  months: number
  days: number
  hours: number
}

/** "P1M", "P7D", "PT4H", "P1Y2M" -> parts. Weeks become days. Unknown input gives zeros. */
export function parseIsoDuration(v: string | null | undefined): IsoDuration {
  const m = /^P(?:(\d+)Y)?(?:(\d+)M)?(?:(\d+)W)?(?:(\d+)D)?(?:T(?:(\d+)H)?)?/.exec(v ?? '')
  const n = (i: number) => Number(m?.[i] ?? 0)
  return { years: n(1), months: n(2), days: n(3) * 7 + n(4), hours: n(5) }
}

export function toIsoDuration(d: Partial<IsoDuration>): string {
  const date = `${d.years ? `${d.years}Y` : ''}${d.months ? `${d.months}M` : ''}${d.days ? `${d.days}D` : ''}`
  const time = d.hours ? `T${d.hours}H` : ''
  return `P${date}${time}` === 'P' ? 'P0D' : `P${date}${time}`
}

/** Adds an ISO duration to a date, the way the server renews (from max(now, expiry)). */
export function addIsoDuration(from: Date, iso: string, times = 1): Date {
  const d = parseIsoDuration(iso)
  const out = new Date(from)
  out.setFullYear(out.getFullYear() + d.years * times, out.getMonth() + d.months * times, out.getDate() + d.days * times)
  out.setHours(out.getHours() + d.hours * times)
  return out
}

/** "203.0.113.42" -> "203.0.113.x", IPv6 keeps the first 3 groups. */
export function maskIp(ip: string | null | undefined): string {
  if (!ip) return ''
  if (ip.includes(':')) return `${ip.split(':').slice(0, 3).join(':')}:…`
  return ip.replace(/\.\d+$/, '.x')
}

/** Fills {name} style placeholders. Unknown ones stay as they are. */
export function fillTemplate(tpl: string, vars: Record<string, string>): string {
  return tpl.replace(/\{(\w+)\}/g, (all, k: string) => vars[k] ?? all)
}

/** wa.me link. Digits only for the phone; no phone opens the contact picker. */
export function whatsappUrl(text: string, phone?: string): string {
  const p = (phone ?? '').replace(/\D/g, '')
  return `https://wa.me/${p}?text=${encodeURIComponent(text)}`
}

/**
 * Phone as international digits for wa.me, like the server's lines.NormalizePhone:
 * a leading + or 00 means it has a country code; otherwise up to 11 digits get cc
 * (settings phone_country_code, 55 by default). Undefined when it cannot be a phone.
 */
export function normalizePhone(raw: string | null | undefined, cc = '55'): string | undefined {
  const s = (raw ?? '').trim()
  let d = s.replace(/\D/g, '')
  if (s.startsWith('+')) {
    // already international
  } else if (d.startsWith('00')) d = d.slice(2)
  else {
    d = d.replace(/^0+/, '')
    if (d.length <= 11) d = (cc || '55') + d
  }
  return d.length >= 8 && d.length <= 15 ? d : undefined
}

/** +55 21 99876 5432 style, for showing who a message goes to. */
export const formatPhone = (d: string) => `+${d}`.replace(/^(\+\d{2})(\d{2})(\d{4,5})(\d{4})$/, '$1 $2 $3-$4')

/** First phone-looking number in free text (reseller notes often hold it). */
export function findPhone(text: string | null | undefined): string | undefined {
  const m = /\+?\d[\d\s().-]{8,}\d/.exec(text ?? '')
  return m ? m[0].replace(/\D/g, '') : undefined
}

/** Random login like "k7m2p9qxba" (no prefix, no look-alike characters). At least 8 characters. */
export function randomLogin(length = 10): string {
  return randomPassword(Math.max(8, length))
}
/** Random password like "k7m2p9qx" (no look-alike characters). */
export function randomPassword(length = 8): string {
  const chars = 'abcdefghjkmnpqrstuvwxyz23456789'
  const buf = crypto.getRandomValues(new Uint32Array(length))
  return Array.from(buf, (n) => chars[n % chars.length]).join('')
}

/** Copies text with a fallback for plain http, where the Clipboard API is missing. */
export async function copyText(text: string) {
  try {
    await navigator.clipboard.writeText(text)
  } catch {
    const el = Object.assign(document.createElement('textarea'), { value: text })
    el.style.position = 'fixed'
    el.style.opacity = '0'
    document.body.append(el)
    el.select()
    document.execCommand('copy')
    el.remove()
  }
}

/** Seeded group names are English; show them in the reader's language. Names an admin typed stay as they are. */
export function groupName(name: string): string {
  const { t, te } = i18n.global
  const k = `ops.groups.defaultNames.${name}`
  return te(k) ? t(k) : name
}
