/** Logs area: GET /logs/*, detections, notes, settings and the streaming logs AI. */
import { api, apiStream, type ListParams, type Page } from './client'
import type { LogAiRequest, LogDetectionDetail, LogDetectionSummary, LogNote, LogSeries, LogSettings, LogsStatus, RawLog } from './types'

export type Row = Record<string, unknown>

export interface AiDone {
  provider: string
  model: string
  tokens_in: number
  tokens_out: number
  refused: boolean
  lang: string
  pseudonyms: Record<string, { id: number; username: string }>
}

export interface AiHandlers {
  used?: (d: { items: string[]; include_ips: boolean }) => void
  tool?: (d: { name: string; input: unknown }) => void
  text?: (s: string) => void
  done?: (d: AiDone) => void
  error?: (d: { code: string; message: string }) => void
}

function ai(path: string, body: LogAiRequest, query: ListParams, h: AiHandlers, signal?: AbortSignal) {
  return apiStream(path, { method: 'POST', body, query, signal }, (ev, data) => {
    if (ev === 'text') h.text?.((data as { text: string }).text)
    else if (ev === 'used') h.used?.(data as never)
    else if (ev === 'tool') h.tool?.(data as never)
    else if (ev === 'done') h.done?.(data as AiDone)
    else if (ev === 'error') h.error?.(data as never)
  })
}

export const logsApi = {
  /** Any list endpoint of the Logs area (own or reused), JSON page. */
  list: (path: string, params: ListParams) => api<Page<Row>>(path, { query: params }),
  csv: (path: string, params: ListParams) => api<Blob>(path, { query: { ...params, format: 'csv', page: 1, per_page: 10000 }, blob: true }),
  series: (params: ListParams) => api<LogSeries>('/logs/events/series', { query: params }),
  status: () => api<LogsStatus>('/logs/status'),
  raw: (query: ListParams) => api<RawLog>('/logs/raw', { query }),
  settings: () => api<LogSettings>('/logs/settings'),
  updateSettings: (body: Partial<LogSettings>) => api<LogSettings>('/logs/settings', { method: 'PATCH', body }),
  detection: (kind: string, id: number) => api<LogDetectionDetail>(`/logs/detections/${kind}/${id}`),
  detectionAction: (kind: string, id: number, action: 'mark' | 'clear' | 'disable' | 'allow') =>
    api<void>(`/logs/detections/${kind}/${id}/action`, { body: { action } }),
  detectionSummary: () => api<LogDetectionSummary>('/logs/detections/summary'),
  notes: (params: ListParams) => api<Page<LogNote>>('/logs/notes', { query: params }),
  createNote: (body: { view?: string; title?: string; body: string }) => api<LogNote>('/logs/notes', { body }),
  deleteNote: (id: number) => api<void>(`/logs/notes/${id}`, { method: 'DELETE' }),
  analyze: (body: LogAiRequest, query: ListParams, h: AiHandlers, signal?: AbortSignal) => ai('/logs/ai/analyze', body, query, h, signal),
  ask: (body: LogAiRequest, h: AiHandlers, signal?: AbortSignal) => ai('/logs/ai/ask', body, {}, h, signal),
}
