import { z } from 'zod'
import { ApiError } from '@/api/client'
import type { Line, LineUpdate } from '@/api/types'
import { msg } from '@/lib/zod-form'

/** Form values shared by the create page and the editor. Text areas hold one item per line. */
export const lineSchema = z.object({
  username: z.string().min(3, msg('validation.minLength', { min: 3 })).regex(/^[A-Za-z0-9._@-]+$/, 'validation.username'),
  password: z.string().min(4, msg('validation.minLength', { min: 4 })),
  reseller_notes: z.string().optional(),
  client_name: z.string().trim().max(100, msg('validation.maxLength', { max: 100 })).optional(),
  // The server adds the country code and checks again; this only catches letters and typos.
  client_phone: z.string().trim().regex(/^(\+?[\d\s().-]{8,20})?$/, 'ops.lines.phoneInvalid').optional(),
  // @name, t.me/name or https://t.me/name: the server keeps the bare name.
  client_telegram: z.string().trim().max(64, msg('validation.maxLength', { max: 64 })).optional(),
  client_email: z.string().trim().max(254, msg('validation.maxLength', { max: 254 })).regex(/^([^\s@<>]+@[^\s@<>]+\.[^\s@<>]+)?$/, 'ops.lines.emailInvalid').optional(),
  notes: z.string().optional(),
  max_connections: z.string().regex(/^\d*$/, 'validation.invalid').optional(),
  connection_policy: z.enum(['kick_oldest', 'reject']).optional(),
  connections_line_id: z.number().nullable().optional(),
  bouquet_ids: z.array(z.number()).optional(),
  allowed_outputs: z.array(z.enum(['ts', 'm3u8', 'mpd'])).optional(),
  allowed_ips: z.string().optional(),
  allowed_user_agents: z.string().optional(),
  forced_country: z.string().regex(/^([A-Za-z]{2})?$/, 'ops.lines.countryCode').optional(),
  exp_date: z.string().optional(),
  owner_id: z.string().optional(),
  package_id: z.string().optional(),
  is_restreamer: z.boolean().optional(),
  hide_adult: z.boolean().optional(),
  live_format: z.enum(['default', 'auto', 'hls', 'app']).optional(),
  enabled: z.boolean().optional(),
})
export type LineFormValues = z.input<typeof lineSchema>

const lines = (v?: string) =>
  (v ?? '')
    .split('\n')
    .map((s) => s.trim())
    .filter(Boolean)

export function toFormValues(l: Line): LineFormValues {
  return {
    username: l.username ?? '',
    password: l.password ?? '',
    reseller_notes: l.reseller_notes ?? '',
    client_name: l.client_name ?? '',
    client_phone: l.client_phone ? `+${l.client_phone}` : '',
    client_telegram: l.client_telegram ? `@${l.client_telegram}` : '',
    client_email: l.client_email ?? '',
    notes: l.notes ?? '',
    max_connections: l.max_connections != null ? String(l.max_connections) : '',
    connection_policy: l.connection_policy ?? 'kick_oldest',
    connections_line_id: l.connections_line_id ?? null,
    bouquet_ids: l.bouquet_ids ?? [],
    allowed_outputs: l.allowed_outputs ?? [],
    allowed_ips: (l.allowed_ips ?? []).join('\n'),
    allowed_user_agents: (l.allowed_user_agents ?? []).join('\n'),
    forced_country: l.forced_country ?? '',
    exp_date: l.exp_date ? l.exp_date.slice(0, 10) : '',
    owner_id: l.owner_id ? String(l.owner_id) : '',
    package_id: l.package_id ? String(l.package_id) : 'none',
    is_restreamer: l.is_restreamer,
    hide_adult: l.hide_adult ?? false,
    live_format: l.live_format ?? 'default',
    enabled: l.enabled,
  }
}

/** Only the advanced fields the person touched, so package defaults still apply on create. */
export function advancedPayload(v: LineFormValues, dirty: (name: keyof LineFormValues) => boolean, admin: boolean): Partial<LineUpdate> {
  const out: Partial<LineUpdate> = {}
  if (dirty('max_connections') && v.max_connections) out.max_connections = Number(v.max_connections)
  if (dirty('connection_policy')) out.connection_policy = v.connection_policy
  if (dirty('bouquet_ids')) out.bouquet_ids = v.bouquet_ids
  if (dirty('allowed_outputs')) out.allowed_outputs = v.allowed_outputs
  if (dirty('allowed_ips')) out.allowed_ips = lines(v.allowed_ips)
  if (dirty('allowed_user_agents')) out.allowed_user_agents = lines(v.allowed_user_agents)
  if (dirty('forced_country')) out.forced_country = v.forced_country ? v.forced_country.toUpperCase() : null
  if (dirty('reseller_notes')) out.reseller_notes = v.reseller_notes ?? ''
  if (dirty('client_name')) out.client_name = v.client_name ?? ''
  if (dirty('client_phone')) out.client_phone = v.client_phone ?? ''
  if (dirty('client_telegram')) out.client_telegram = v.client_telegram ?? ''
  if (dirty('client_email')) out.client_email = v.client_email ?? ''
  if (dirty('live_format')) out.live_format = v.live_format
  if (dirty('hide_adult')) out.hide_adult = Boolean(v.hide_adult)
  if (admin) {
    if (dirty('notes')) out.notes = v.notes ?? ''
    if (dirty('exp_date')) out.exp_date = v.exp_date ? new Date(`${v.exp_date}T23:59:59`).toISOString() : null
    if (dirty('owner_id') && v.owner_id) out.owner_id = Number(v.owner_id)
    if (dirty('package_id') && v.package_id) out.package_id = v.package_id === 'none' ? null : Number(v.package_id)
    if (dirty('connections_line_id')) out.connections_line_id = v.connections_line_id ?? null
    if (dirty('is_restreamer')) out.is_restreamer = Boolean(v.is_restreamer)
  }
  return out
}

/** Server field errors (validation_failed) as form errors. */
export function serverFieldErrors(e: unknown): Record<string, string> | null {
  if (!(e instanceof ApiError) || e.code !== 'validation_failed') return null
  const fields = (e.details as { fields?: Record<string, string> } | undefined)?.fields
  return fields ?? null
}
