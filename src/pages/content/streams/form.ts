import { z } from 'zod'
import type { CreatedChannel, CreatedChannelItem, ScheduledRestart, Stream, StandbyWindow, StreamMode, StreamSource } from '@/api/types'
import type { NoticeChoices } from '@/api/notices'
import { msg } from '@/lib/zod-form'
import { toNum } from '../shared/lib'

export type Quality = NonNullable<StreamSource['qualities']>[number]
export type AudioTrack = NonNullable<StreamSource['audio_tracks']>[number]

/** Editor shape. Selects work with strings, so ids are strings here ('none' for no value). */
export interface SourceForm {
  id?: number
  url: string
  account_id: string
  user_agent: string
  /** One "Name: value" per line. */
  headers: string
  enabled: boolean
  /** DASH representation id; '' = best quality. */
  variant: string
  /** DASH or HLS qualities the last test found, kept with the source. */
  qualities: Quality[]
  /** DASH audio track id; '' = every audio. */
  audio_variant: string
  /** DASH audio tracks the last test found, kept with the source. */
  audio_tracks: AudioTrack[]
  /** Network options (SourceNetwork): system defaults, or custom proxy, bind and DNS. */
  net_mode: 'system' | 'custom'
  net_proxy: string
  net_bind: string
  net_dns_mode: 'system' | 'dns' | 'doh'
  net_dns: string
  /** Plugin that gives a new URL when this source fails (hook stream.url), and its switch. */
  url_module: string
  url_module_on: boolean
  last_status?: StreamSource['last_status']
  last_error?: string
}
export interface FlagForm {
  flag: string
  value: string
}
export interface StreamForm {
  name: string
  category_id: string
  logo_url: string
  epg_channel_id: number | null
  enabled: boolean
  is_adult: boolean
  notes: string
  mode: StreamMode
  on_demand: boolean
  user_agent: string
  http_proxy: string
  ffmpeg_version: string
  /** Null is off. */
  scheduled_restart: ScheduledRestart | null
  probe_size: string
  analyze_duration_ms: string
  custom_sid: string
  input_flags: FlagForm[]
  output_flags: FlagForm[]
  sources: SourceForm[]
  items: CreatedChannelItem[]
  shuffle: boolean
  dash_output: DashOutput
  archive_enabled: boolean
  fast_detection: boolean
  fps_restart: boolean
  fps_threshold: string
  audio_restart_loss: boolean
  priority_backup: boolean
  /** Warm backup: a second source runs in the background (StreamConfig.HotStandby). */
  hot_standby: boolean
  /** Weekly ranges in the panel timezone; empty = always. */
  hot_standby_schedule: StandbyWindow[]
  archive_days: string
  /** Notice videos; a reason left out follows the panel. */
  notices: NoticeChoices
  archive_node_id: string
  /** Adaptive HLS: live channels offered as qualities of this one. */
  adaptive_variants: number[]
}
export type DashOutput = NonNullable<Stream['dash_output']>

/** Fields inside collapsed or unmounted parts of the editor can come back undefined. */
const str = (v?: string | null) => (v ?? '').trim()

export const NONE = 'none'
/** Qualities of a DASH source, the highest first: the node plays that one without a choice. */
export const byBitrate = (list: Quality[]) => [...list].sort((a, b) => (b.bitrate_kbps ?? 0) - (a.bitrate_kbps ?? 0))
const UA = 'user-agent'

export const SOURCE_URL = /^(https?|rtmps?|rtsp|udp|rtp|srt):\/\/\S+$/i

export function streamSchema(kind: 'live' | 'radio' | 'created') {
  return z
    .object({
      name: z.string().trim().min(1, 'validation.required').max(200, msg('content.validation.maxLength', { max: 200 })),
      logo_url: z.union([z.literal(''), z.url('content.validation.url')]),
      probe_size: z.string().regex(/^\d*$/, 'content.validation.number'),
      analyze_duration_ms: z.string().regex(/^\d*$/, 'content.validation.number'),
      http_proxy: z.union([z.literal(''), z.string().regex(/^https?:\/\/\S+$/i, 'content.validation.proxy')]),
      // 24/7 channels play a playlist: they have no sources (a new form starts with one empty source row).
      sources:
        kind === 'created'
          ? z.array(z.unknown())
          : z.array(
              z.object({
                url: z.string().trim().regex(SOURCE_URL, 'content.validation.sourceUrl'),
                headers: z.string().refine((h) => h.split('\n').every((l) => !l.trim() || /^[\w-]+\s*:/.test(l)), 'content.validation.headers'),
                net_proxy: z.union([z.literal(''), z.string().trim().regex(/^(https?|socks5h?):\/\/\S+$/i, 'content.validation.netProxy')]).optional(),
              }).loose().refine((s) => !s.url_module_on || !!s.url_module, { path: ['url_module'], message: 'content.validation.urlModule' }), // the form saves what this returns: without it the other source fields are lost
            ),
      items: z.array(z.unknown()),
    })
    .loose()
    .superRefine((v, ctx) => {
      if (kind !== 'created' && v.sources.length === 0)
        ctx.addIssue({ code: 'custom', path: ['sources'], message: 'content.validation.oneSource' })
      if (kind === 'created' && v.items.length === 0)
        ctx.addIssue({ code: 'custom', path: ['items'], message: 'content.validation.oneItem' })
      if (kind === 'created') return
      const daysStr = typeof v.archive_days === 'string' ? v.archive_days : ''
      const days = Number(daysStr || 0)
      if (v.archive_enabled && (!/^\d+$/.test(daysStr) || days < 1 || days > 30))
        ctx.addIssue({ code: 'custom', path: ['archive_days'], message: msg('content.validation.between', { min: 1, max: 30 }) })
      if (v.archive_enabled && (!v.archive_node_id || v.archive_node_id === NONE))
        ctx.addIssue({ code: 'custom', path: ['archive_node_id'], message: 'content.archive.needNode' })
    })
}

/** ["-re", "-fflags", "+genpts"] -> [{flag:"-re", value:""}, {flag:"-fflags", value:"+genpts"}] */
export function toFlags(args: string[] = []): FlagForm[] {
  const out: FlagForm[] = []
  for (let i = 0; i < args.length; i++) {
    const flag = args[i] ?? ''
    const next = args[i + 1]
    if (next !== undefined && !/^-[a-z]/i.test(next)) {
      out.push({ flag, value: next })
      i++
    } else out.push({ flag, value: '' })
  }
  return out
}
export const fromFlags = (f: FlagForm[]) => f.filter((x) => x.flag).flatMap((x) => (str(x.value) ? [x.flag, str(x.value)] : [x.flag]))

export function toSourceForm(s: StreamSource): SourceForm {
  const headers = Object.entries((s.headers ?? {}) as Record<string, string>)
  return {
    id: s.id,
    url: s.url,
    account_id: s.account_id ? String(s.account_id) : NONE,
    user_agent: headers.find(([k]) => k.toLowerCase() === UA)?.[1] ?? '',
    headers: headers
      .filter(([k]) => k.toLowerCase() !== UA)
      .map(([k, v]) => `${k}: ${v}`)
      .join('\n'),
    enabled: s.enabled !== false,
    variant: s.variant ?? '',
    qualities: s.qualities ?? [],
    audio_variant: s.audio_variant ?? '',
    audio_tracks: s.audio_tracks ?? [],
    ...netForm(s.network),
    url_module: s.url_module ?? '',
    url_module_on: s.url_module_on ?? false,
    last_status: s.last_status,
    last_error: s.last_error,
  }
}

/** "Name: value" lines -> [name, value] pairs, blank lines dropped. */
export const headerLines = (h = '') =>
  h
    .split('\n')
    .map((l) => [l.slice(0, l.indexOf(':')).trim(), l.slice(l.indexOf(':') + 1).trim()] as [string, string])
    .filter(([k]) => k)

/** An HLS source keeps every audio until one is chosen; a DASH one plays the first. */
export const keepsAllAudio = (url?: string) => /\.m3u8?$/i.test((url ?? '').trim().split(/[?#]/)[0]!)

export const emptySource = (): SourceForm => ({ url: '', account_id: NONE, user_agent: '', headers: '', enabled: true, variant: '', qualities: [], audio_variant: '', audio_tracks: [], ...netForm(), url_module: '', url_module_on: false })

function netForm(n?: StreamSource['network']): Pick<SourceForm, 'net_mode' | 'net_proxy' | 'net_bind' | 'net_dns_mode' | 'net_dns'> {
  const custom = !!(n?.proxy || n?.bind || n?.dns || n?.doh)
  return {
    net_mode: custom ? 'custom' : 'system',
    net_proxy: n?.proxy ?? '',
    net_bind: n?.bind ?? '',
    net_dns_mode: n?.doh ? 'doh' : n?.dns ? 'dns' : 'system',
    net_dns: n?.doh || n?.dns || '',
  }
}

/** The network options as the API takes them; {} = system defaults. */
export function sourceNetwork(s: SourceForm): NonNullable<StreamSource['network']> {
  if (s.net_mode !== 'custom') return {}
  const dns = s.net_dns.trim()
  const out = { proxy: s.net_proxy.trim(), bind: s.net_bind.trim(), dns: s.net_dns_mode === 'dns' ? dns : '', doh: s.net_dns_mode === 'doh' ? dns : '' }
  return Object.fromEntries(Object.entries(out).filter(([, v]) => v))
}

export function toForm(s?: Partial<Stream & CreatedChannel>): StreamForm {
  return {
    name: s?.name ?? '',
    category_id: s?.category_id ? String(s.category_id) : NONE,
    logo_url: s?.logo_url ?? '',
    epg_channel_id: s?.epg_channel_id ?? null,
    enabled: s?.enabled !== false,
    is_adult: s?.is_adult ?? false,
    notes: s?.notes ?? '',
    mode: s?.mode ?? 'ffmpeg',
    on_demand: s?.on_demand ?? true,
    user_agent: s?.user_agent ?? '',
    http_proxy: s?.http_proxy ?? '',
    ffmpeg_version: s?.ffmpeg_version || NONE,
    scheduled_restart: ((s as Stream | undefined)?.scheduled_restart) ?? null,
    probe_size: s?.probe_size != null ? String(s.probe_size) : '',
    analyze_duration_ms: s?.analyze_duration_ms != null ? String(s.analyze_duration_ms) : '',
    custom_sid: s?.custom_sid ?? '',
    input_flags: toFlags(s?.ffmpeg_input_args),
    output_flags: toFlags(s?.ffmpeg_output_args),
    sources: s?.sources?.map(toSourceForm) ?? (s ? [] : [emptySource()]),
    items: s?.items ?? [],
    shuffle: s?.shuffle ?? false,
    dash_output: (s as Stream | undefined)?.dash_output ?? 'off',
    archive_enabled: (s as Stream | undefined)?.archive_enabled ?? false,
    fast_detection: (s as Stream | undefined)?.fast_detection ?? false,
    fps_restart: (s as Stream | undefined)?.fps_restart ?? false,
    fps_threshold: String((s as Stream | undefined)?.fps_threshold ?? 90),
    audio_restart_loss: (s as Stream | undefined)?.audio_restart_loss ?? false,
    priority_backup: (s as Stream | undefined)?.priority_backup ?? true,
    hot_standby: (s as Stream | undefined)?.hot_standby ?? false,
    hot_standby_schedule: ((s as Stream | undefined)?.hot_standby_schedule ?? []).map((w) => ({ ...w, days: [...w.days] })),
    archive_days: String((s as Stream | undefined)?.archive_days ?? 7),
    archive_node_id: (s as Stream | undefined)?.archive_node_id ? String((s as Stream).archive_node_id) : NONE,
    notices: { ...(s as Stream | undefined)?.notices },
    adaptive_variants: [...((s as Stream | undefined)?.adaptive_variants ?? [])],
  }
}

export function toBody(f: StreamForm, kind: 'live' | 'radio' | 'created') {
  const common = {
    name: str(f.name),
    category_id: f.category_id === NONE ? null : Number(f.category_id),
    logo_url: str(f.logo_url),
    epg_channel_id: f.epg_channel_id,
    enabled: f.enabled,
    is_adult: !!f.is_adult,
    notes: f.notes ?? '',
    on_demand: f.on_demand,
    custom_sid: str(f.custom_sid),
    ffmpeg_input_args: fromFlags(f.input_flags ?? []),
    ffmpeg_output_args: fromFlags(f.output_flags ?? []),
  }
  if (kind === 'created')
    return { ...common, items: f.items.map((i) => ({ movie_id: i.movie_id ?? null, episode_id: i.episode_id ?? null })), shuffle: f.shuffle }
  return {
    ...common,
    mode: f.mode,
    dash_output: f.dash_output ?? 'off',
    archive_enabled: !!f.archive_enabled,
    fast_detection: !!f.fast_detection,
    fps_restart: !!f.fps_restart,
    fps_threshold: toNum(f.fps_threshold) ?? 90,
    audio_restart_loss: !!f.audio_restart_loss,
    priority_backup: f.priority_backup !== false,
    // One source cannot have a warm backup: the option stays off.
    hot_standby: !!f.hot_standby && (f.sources?.length ?? 0) > 1,
    hot_standby_schedule: f.hot_standby_schedule ?? [],
    archive_days: toNum(f.archive_days) ?? 7,
    archive_node_id: !f.archive_node_id || f.archive_node_id === NONE ? null : Number(f.archive_node_id),
    ...(kind === 'live' ? { adaptive_variants: f.adaptive_variants ?? [], notices: f.notices ?? {} } : {}),
    user_agent: str(f.user_agent),
    http_proxy: str(f.http_proxy),
    ffmpeg_version: !f.ffmpeg_version || f.ffmpeg_version === NONE ? '' : f.ffmpeg_version,
    scheduled_restart: f.mode === 'direct' ? null : (f.scheduled_restart ?? null),
    probe_size: toNum(f.probe_size),
    analyze_duration_ms: toNum(f.analyze_duration_ms),
    sources: f.sources.map(
      (s, position): StreamSource => ({
        ...(s.id ? { id: s.id } : {}),
        position,
        url: str(s.url),
        account_id: s.account_id === NONE ? null : Number(s.account_id),
        enabled: s.enabled,
        variant: str(s.variant),
        qualities: s.qualities ?? [],
        audio_variant: str(s.audio_variant),
        audio_tracks: s.audio_tracks ?? [],
        network: sourceNetwork(s),
        url_module: s.url_module ?? '',
        url_module_on: !!s.url_module_on,
        headers: Object.fromEntries([...(str(s.user_agent) ? [['User-Agent', str(s.user_agent)]] : []), ...headerLines(s.headers)]),
      }),
    ),
  }
}
