/**
 * The Logs views. Each one is a server list (own /logs/* endpoints or a reused one),
 * its columns, the shared filters it understands and how they map to its query.
 */
import type { Role } from '@/api/types'

export type Format =
  | 'text'
  | 'event'
  | 'mono'
  | 'time'
  | 'line'
  | 'user'
  | 'ip'
  | 'ipPlayer'
  | 'bytes'
  | 'duration'
  | 'ms'
  | 'number'
  | 'level'
  | 'bool'
  | 'score'
  | 'status'
  | 'evidence'
  | 'json'
  | 'content'
  | 'endReason'
  | 'channel'

export interface ViewColumn {
  key: string
  format: Format
  sortable?: boolean
  hidden?: boolean
  /** Key of logs.col when it is not the column key. */
  label?: string
}

/** Shared filter bar fields. */
export type FilterKey = 'line_id' | 'reseller_id' | 'stream_id' | 'node_id' | 'ip' | 'country' | 'level'

export interface LogView {
  id: string
  path: string
  /** Extra fixed query (type family, detection kind). */
  fixed?: Record<string, string>
  roles: Role[]
  permission: string
  columns: ViewColumn[]
  /** Shared filter -> query parameter of this endpoint. */
  filters: Partial<Record<FilterKey, string>>
  /** Sends from/to. */
  range?: boolean
  csv?: boolean
  /** Refresh every few seconds with a pause switch. */
  live?: boolean
  /** Chart above the table. */
  chart?: 'series' | 'ranks'
  /** Row opens the detection drawer. */
  detection?: 'restream' | 'vod_theft'
  rowKey?: string
  /** Name of the tab (logs.views.<label>) when it is not the id. */
  label?: string
}

const ev = { line_id: 'line_id', reseller_id: 'reseller_id', stream_id: 'stream_id', node_id: 'node_id', ip: 'ip', country: 'country', level: 'level' } as const
const ADMIN: Role[] = ['admin']
const ANY: Role[] = ['admin', 'reseller']

export const VIEWS: LogView[] = [
  {
    id: 'activity', path: '/history/connections', roles: ANY, permission: 'stats:read', range: true, rowKey: 'session_id',
    filters: { line_id: 'line_id', stream_id: 'content_id', node_id: 'node_id', ip: 'ip' },
    columns: [
      { key: 'started_at', format: 'time', sortable: true }, { key: 'line', format: 'line' }, { key: 'content_name', format: 'content' },
      { key: 'node_id', format: 'number' }, { key: 'ip', format: 'ip' }, { key: 'user_agent', format: 'text', hidden: true },
      { key: 'duration_s', format: 'duration', sortable: true }, { key: 'bytes_out', format: 'bytes', sortable: true }, { key: 'end_reason', format: 'endReason' },
    ],
  },
  {
    id: 'live', path: '/connections', roles: ANY, permission: 'connections:read', live: true, rowKey: 'session_id',
    filters: { line_id: 'line_id', reseller_id: 'owner_id', stream_id: 'content_id', node_id: 'node_id', ip: 'ip', country: 'country_code' },
    columns: [
      { key: 'started_at', format: 'time' }, { key: 'line', format: 'line' }, { key: 'content_name', format: 'content' }, { key: 'node_name', format: 'text' },
      { key: 'ip', format: 'ip' }, { key: 'user_agent', format: 'text' }, { key: 'bitrate_kbps', format: 'number' }, { key: 'bytes_out', format: 'bytes' },
    ],
  },
  {
    id: 'lineIps', path: '/logs/line-ips', roles: ANY, permission: 'logs:read', range: true, csv: true,
    filters: { line_id: 'line_id', reseller_id: 'reseller_id', ip: 'ip', country: 'country' },
    columns: [
      { key: 'line', format: 'line' }, { key: 'ip', format: 'ip' }, { key: 'sessions', format: 'number', sortable: true },
      { key: 'first_at', format: 'time', sortable: true }, { key: 'last_at', format: 'time', sortable: true }, { key: 'isp', format: 'text' },
      { key: 'other_lines', format: 'number' }, { key: 'bytes', format: 'bytes' },
    ],
  },
  {
    id: 'client', path: '/logs/events', fixed: { type: 'client' }, roles: ANY, permission: 'logs:read', range: true, csv: true, filters: ev,
    columns: [
      { key: 'at', format: 'time', sortable: true }, { key: 'level', format: 'level' }, { key: 'type', format: 'mono' }, { key: 'code', format: 'mono' },
      { key: 'line', format: 'line' }, { key: 'content_name', format: 'content' }, { key: 'ip', format: 'ip' }, { key: 'user_agent', format: 'text' },
    ],
  },
  {
    id: 'streamErrors', path: '/logs/events', fixed: { type: 'stream' }, roles: ADMIN, permission: 'logs:read', range: true, csv: true, chart: 'series',
    filters: { stream_id: 'stream_id', node_id: 'node_id', level: 'level' },
    columns: [
      { key: 'at', format: 'time', sortable: true }, { key: 'level', format: 'level' }, { key: 'type', format: 'mono' }, { key: 'code', format: 'mono' },
      { key: 'content_name', format: 'content' }, { key: 'node_id', format: 'number' }, { key: 'msg', format: 'text' },
    ],
  },
  {
    id: 'vodErrors', path: '/logs/events', fixed: { type: 'client.vod_fail' }, roles: ADMIN, permission: 'logs:read', range: true, csv: true, chart: 'series',
    filters: { line_id: 'line_id', reseller_id: 'reseller_id', node_id: 'node_id', ip: 'ip' },
    columns: [
      { key: 'at', format: 'time', sortable: true }, { key: 'type', format: 'event' }, { key: 'content_name', format: 'content' }, { key: 'line', format: 'line' },
      { key: 'ip', format: 'ip' }, { key: 'user_agent', format: 'text' }, { key: 'node_id', format: 'number' },
    ],
  },
  {
    id: 'ranks', path: '/logs/stream-ranks', roles: ADMIN, permission: 'logs:read', range: true, csv: true, chart: 'ranks', filters: { node_id: 'node_id' },
    columns: [
      { key: 'rank', format: 'number' }, { key: 'name', format: 'text' }, { key: 'content_kind', format: 'text' }, { key: 'viewers', format: 'number' },
      { key: 'hours', format: 'number' }, { key: 'bytes', format: 'bytes' }, { key: 'sessions', format: 'number' },
    ],
  },
  {
    id: 'ondemand', path: '/logs/ondemand', roles: ADMIN, permission: 'logs:read', range: true, csv: true, filters: { stream_id: 'stream_id', node_id: 'node_id' },
    columns: [
      { key: 'name', format: 'text' }, { key: 'starts', format: 'number', sortable: true }, { key: 'ready', format: 'number' },
      { key: 'fails', format: 'number', sortable: true }, { key: 'idle_stops', format: 'number' }, { key: 'avg_start_ms', format: 'ms', sortable: true },
      { key: 'p95_start_ms', format: 'ms' }, { key: 'last_at', format: 'time', sortable: true },
    ],
  },
  {
    id: 'opentime', path: '/logs/open-times', roles: ADMIN, permission: 'logs:read', range: true, filters: {}, rowKey: 'stream_id',
    columns: [
      { key: 'name', format: 'channel' }, { key: 'sessions', format: 'number' }, { key: 'avg_ms', format: 'ms' }, { key: 'p95_ms', format: 'ms' },
      { key: 'avg_control_ms', format: 'ms' }, { key: 'avg_node_ms', format: 'ms' },
    ],
  },
  {
    id: 'restream', path: '/logs/detections', fixed: { kind: 'restream' }, roles: ADMIN, permission: 'logs:read', csv: true, detection: 'restream',
    filters: { line_id: 'line_id', reseller_id: 'reseller_id' },
    columns: [
      { key: 'line', format: 'line' }, { key: 'owner', format: 'user' }, { key: 'score', format: 'score', sortable: true }, { key: 'status', format: 'status' },
      { key: 'evidence', format: 'evidence' }, { key: 'updated_at', format: 'time', sortable: true },
    ],
  },
  {
    id: 'theft', path: '/logs/detections', fixed: { kind: 'vod_theft' }, roles: ADMIN, permission: 'logs:read', csv: true, detection: 'vod_theft',
    filters: { line_id: 'line_id', reseller_id: 'reseller_id' },
    columns: [
      { key: 'line', format: 'line' }, { key: 'owner', format: 'user' }, { key: 'score', format: 'score', sortable: true }, { key: 'status', format: 'status' },
      { key: 'evidence', format: 'evidence' }, { key: 'updated_at', format: 'time', sortable: true },
    ],
  },
  {
    id: 'panel', path: '/logs/events', fixed: { type: 'panel' }, roles: ADMIN, permission: 'logs:read', range: true, csv: true, chart: 'series', filters: { ip: 'ip' },
    columns: [
      { key: 'at', format: 'time', sortable: true }, { key: 'code', format: 'mono' }, { key: 'msg', format: 'mono' }, { key: 'ip', format: 'ip' },
      { key: 'request_id', format: 'mono' }, { key: 'data', format: 'json', hidden: true },
    ],
  },
  {
    id: 'system', path: '/logs/events', fixed: { type: 'system' }, roles: ADMIN, permission: 'logs:read', range: true, csv: true, live: true,
    filters: { node_id: 'node_id', level: 'level' },
    columns: [
      { key: 'at', format: 'time', sortable: true }, { key: 'level', format: 'level' }, { key: 'node_id', format: 'number' }, { key: 'msg', format: 'text' },
      { key: 'data', format: 'json' },
    ],
  },
  {
    id: 'login', path: '/security/login-attempts', roles: ADMIN, permission: 'security:read', range: true, filters: { ip: 'ip' },
    columns: [
      { key: 'at', format: 'time' }, { key: 'username', format: 'mono' }, { key: 'kind', format: 'text' }, { key: 'success', format: 'bool' },
      { key: 'reason', format: 'text' }, { key: 'ip', format: 'ip' }, { key: 'user_agent', format: 'text', hidden: true },
    ],
  },
  {
    id: 'admin', path: '/audit-log', roles: ANY, permission: 'audit:read', range: true, filters: { reseller_id: 'actor_user_id' },
    columns: [
      { key: 'at', format: 'time' }, { key: 'actor', format: 'user' }, { key: 'action', format: 'mono' }, { key: 'target_type', format: 'text' },
      { key: 'target_id', format: 'number' }, { key: 'ip', format: 'ip' }, { key: 'details', format: 'json', hidden: true },
    ],
  },
  {
    id: 'encoding', path: '/logs/vod-jobs', roles: ADMIN, permission: 'logs:read', csv: true, filters: { node_id: 'node_id' },
    columns: [
      { key: 'id', format: 'number', sortable: true }, { key: 'name', format: 'text' }, { key: 'action', format: 'mono' }, { key: 'node_name', format: 'text' },
      { key: 'status', format: 'status' }, { key: 'progress', format: 'number' }, { key: 'attempts', format: 'number' },
      { key: 'updated_at', format: 'time', sortable: true }, { key: 'message', format: 'text' },
    ],
  },
  {
    id: 'reseller', path: '/logs/reseller-actions', roles: ANY, permission: 'logs:read', range: true, csv: true, filters: { reseller_id: 'reseller_id' },
    columns: [
      { key: 'at', format: 'time', sortable: true }, { key: 'reseller', format: 'user' }, { key: 'action', format: 'mono' }, { key: 'target_type', format: 'text' },
      { key: 'target_id', format: 'number' }, { key: 'credits', format: 'number' },
    ],
  },
  {
    id: 'credits', path: '/logs/credits', roles: ANY, permission: 'logs:read', range: true, csv: true, filters: { reseller_id: 'reseller_id', line_id: 'line_id' },
    columns: [
      { key: 'at', format: 'time', sortable: true }, { key: 'user', format: 'user' }, { key: 'delta', format: 'number', sortable: true },
      { key: 'balance_before', format: 'number' }, { key: 'balance_after', format: 'number' }, { key: 'reason', format: 'text' },
      { key: 'actor', format: 'user' }, { key: 'line', format: 'line' },
    ],
  },
]

/** Everything about one client: the views that can be narrowed to it, without the columns that would repeat it. LineNow shows its live connections. */
export function lineViews(id: number): LogView[] {
  const base = (view: string) => VIEWS.find((v) => v.id === view)!
  const own = (view: string, patch: Partial<LogView> = {}): LogView => {
    const v = { ...base(view), ...patch }
    const filters = { ...v.filters }
    delete filters.line_id
    delete filters.reseller_id
    return {
      ...v,
      filters,
      fixed: { ...v.fixed, ...(view === 'admin' ? { target_type: 'line', target_id: String(id) } : { line_id: String(id) }) },
      // The page is narrower here: the player goes under its IP instead of in a column of its own.
      columns: v.columns
        .filter((c) => !['line', 'owner', 'target_type', 'target_id', 'user_agent'].includes(c.key))
        .map((c) => (c.key === 'details' ? { ...c, hidden: false } : c.key === 'ip' && v.columns.some((x) => x.key === 'user_agent') ? { ...c, format: 'ipPlayer', label: 'ip_player' } : c)),
    }
  }
  return [
    own('activity'),
    // No type: plays, refusals and detections. The server gives resellers only the client events.
    own('client', { label: 'lineEvents', fixed: {}, columns: [
      { key: 'at', format: 'time', sortable: true }, { key: 'type', format: 'event' }, { key: 'content_name', format: 'content' },
      { key: 'ip', format: 'ip' }, { key: 'user_agent', format: 'text' }, { key: 'level', format: 'level', hidden: true },
      { key: 'code', format: 'mono', hidden: true }, { key: 'msg', format: 'text', hidden: true }, { key: 'data', format: 'json', hidden: true },
    ] }),
    own('lineIps', { label: 'lineAddresses' }),
    own('admin', { label: 'lineChanges' }),
    own('credits', { label: 'lineCredits' }),
    own('restream'),
    own('theft'),
  ]
}

export const RANGES = { '1h': 1, '24h': 24, '7d': 168, '30d': 720 } as const
