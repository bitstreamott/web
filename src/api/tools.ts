import { api, type ListParams } from './client'
import type { Paged } from './content'
import type {
  BulkResult,
  ChannelOrderItem,
  MassDeletePreview,
  SourceReplaceResult,
  StreamHealthSummary,
  StreamMassEdit,
  ToolsItem,
  ToolsItemType,
  ToolsJob,
  VodMassEdit,
} from './types'

/** Filters shared by the pickers (GET /tools/items) and "select all matching" (GET /tools/match). */
export interface ToolsFilter {
  q?: string
  category_id?: number
  node_id?: number
  enabled?: boolean
}

export interface Reauth {
  password: string
  totp_code?: string
}

type Target = { type: ToolsItemType; ids?: number[]; all?: boolean }

/** Kinds that mass edit works on, and the bulk endpoint that owns each. */
export const editEndpoint = {
  live: '/streams/bulk',
  radio: '/streams/bulk',
  created: '/streams/bulk',
  movie: '/movies/bulk',
  series: '/series/bulk',
  episode: '/episodes/bulk',
} as const
export type EditType = keyof typeof editEndpoint

export const toolsApi = {
  items: (type: ToolsItemType, query: ListParams & ToolsFilter) => api<Paged<ToolsItem>>('/tools/items', { query: { type, ...query } }),
  match: (type: ToolsItemType, query: ToolsFilter) =>
    api<{ ids: number[]; total: number }>('/tools/match', { query: { type, ...query } }),
  deletePreview: (body: Target) => api<MassDeletePreview>('/tools/mass-delete/preview', { body }),
  massDelete: (body: Target & Reauth & { confirm: string; backup: boolean }) => api<ToolsJob>('/tools/mass-delete', { body }),
  job: (id: string) => api<ToolsJob>(`/tools/jobs/${id}`),
  order: (kind: 'live' | 'radio' | 'movie', category_id?: number) =>
    api<{ data: ChannelOrderItem[] }>('/tools/channel-order', { query: { kind, category_id } }).then((r) => r.data),
  saveOrder: (kind: 'live' | 'radio' | 'movie', ids: number[], category_id?: number) =>
    api<void>('/tools/channel-order', { method: 'PUT', body: { kind, ids, category_id: category_id ?? null } }),
  sourceReplace: (body: { find: string; replace: string; targets?: ('channels' | 'movies' | 'episodes')[]; kind?: string; category_id?: number; node_id?: number; apply: boolean }) =>
    api<SourceReplaceResult>('/tools/source-replace', { body }),
  /** Mass edit: the "update" action of the type's bulk endpoint. */
  edit: (type: EditType, ids: number[], params: StreamMassEdit | VodMassEdit) =>
    api<BulkResult>(editEndpoint[type], { body: { ids, action: 'update', params } }),
  expiredLines: (action: 'disable' | 'delete', auth: Reauth) => api<{ lines: number }>('/tools/quick/expired-lines', { body: { action, ...auth } }),
  clearLogs: (days: number, auth: Reauth) =>
    api<{ log_events: number; connection_history: number }>('/tools/quick/clear-logs', { body: { days, ...auth } }),
  unblockIps: () => api<{ unblocked: number }>('/tools/quick/unblock-ips', { method: 'POST' }),
  streamHealth: () => api<StreamHealthSummary>('/tools/quick/stream-health'),
  killConnections: (body: { all?: boolean; line_ids?: number[]; content_id?: number; node_id?: number }) =>
    api<{ killed: number }>('/connections/kill', { body }),
  flushCache: (targets: string[]) => api<unknown>('/cache/flush', { body: { targets } }),
}

/** Runs fn over ids in chunks of size, reporting progress. Collects every BulkResult. */
export async function inChunks(ids: number[], size: number, fn: (chunk: number[]) => Promise<BulkResult>, progress: (done: number) => void) {
  const out: BulkResult = { succeeded: [], failed: [] }
  for (let i = 0; i < ids.length; i += size) {
    const r = await fn(ids.slice(i, i + size))
    out.succeeded.push(...r.succeeded)
    out.failed.push(...r.failed)
    progress(Math.min(i + size, ids.length))
  }
  return out
}
