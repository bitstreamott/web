/** Module (plugin) endpoints: store, install, enable, settings, health, and the bundles the panel loads. */
import { api } from './client'
import type { Module, ModuleHealth, ModuleLogLine, ModuleNotice, ModuleReview, ModulesConfig, ModuleUI, Store } from './types'

export const modulesApi = {
  list: () => api<{ data: Module[]; safe_mode: boolean }>('/modules'),
  get: (id: string) => api<Module>(`/modules/${id}`),
  enable: (id: string) => api<Module>(`/modules/${id}/enable`, { method: 'POST' }),
  disable: (id: string) => api<Module>(`/modules/${id}/disable`, { method: 'POST' }),
  settings: (id: string, values: Record<string, unknown>) =>
    api<Module>(`/modules/${id}/settings`, { method: 'PUT', body: { values } }),
  setNodes: (id: string, node_ids: number[]) => api<Module>(`/modules/${id}/nodes`, { method: 'PUT', body: { node_ids } }),
  health: (id: string) => api<ModuleHealth>(`/modules/${id}/health`),
  logs: (id: string) => api<{ data: ModuleLogLine[] }>(`/modules/${id}/logs`),
  uninstall: (id: string, keepData: boolean) =>
    api<void>(`/modules/${id}`, { method: 'DELETE', query: { keep_data: keepData } }),
  config: () => api<ModulesConfig>('/modules/config'),
  setConfig: (body: { safe_mode: boolean }) => api<ModulesConfig>('/modules/config', { method: 'PUT', body }),
  ui: () => api<{ safe_mode: boolean; data: ModuleUI[] }>('/modules/ui'),
  notices: () => api<{ data: ModuleNotice[] }>('/modules/notices'),
  dismissNotice: (id: string, key: string) => api<void>(`/modules/${id}/notices/${key}`, { method: 'DELETE' }),
}

/** The Bitstream store. This panel's server asks it; the browser never does. */
export const storeApi = {
  list: () => api<Store>('/store'),
  refresh: () => api<void>('/store/refresh', { method: 'POST' }),
  photo: (id: number) => api<Blob>(`/store/photos/${id}`, { blob: true }),
  inspect: (id: string) => api<ModuleReview>(`/store/plugins/${id}/inspect`, { method: 'POST' }),
  install: (id: string, body: { version: string; password?: string; code?: string; enable?: boolean; node_ids?: number[] }) =>
    api<Module>(`/store/plugins/${id}/install`, { method: 'POST', body }),
  request: (id: string, note: string) => api<void>(`/store/plugins/${id}/request`, { method: 'POST', body: { note } }),
}
