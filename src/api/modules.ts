/** Module (plugin) endpoints: install, enable, settings, health, and the bundles the panel loads. */
import { api } from './client'
import type { Module, ModuleHealth, ModuleLogLine, ModuleReview, ModulesConfig, ModuleTrustedKey, ModuleUI } from './types'

function packageForm(file: File, extra: Record<string, string> = {}) {
  const f = new FormData()
  f.append('file', file)
  for (const [k, v] of Object.entries(extra)) f.append(k, v)
  return f
}

export const modulesApi = {
  list: () => api<{ data: Module[]; safe_mode: boolean }>('/modules'),
  get: (id: string) => api<Module>(`/modules/${id}`),
  inspect: (file: File) => api<ModuleReview>('/modules/inspect', { method: 'POST', body: packageForm(file) }),
  install: (file: File, password: string, code: string, enable: boolean) =>
    api<Module>('/modules', { method: 'POST', body: packageForm(file, { password, code, enable: String(enable) }) }),
  enable: (id: string) => api<Module>(`/modules/${id}/enable`, { method: 'POST' }),
  disable: (id: string) => api<Module>(`/modules/${id}/disable`, { method: 'POST' }),
  settings: (id: string, values: Record<string, unknown>) => api<Module>(`/modules/${id}/settings`, { method: 'PUT', body: { values } }),
  health: (id: string) => api<ModuleHealth>(`/modules/${id}/health`),
  logs: (id: string) => api<{ data: ModuleLogLine[] }>(`/modules/${id}/logs`),
  uninstall: (id: string, keepData: boolean) => api<void>(`/modules/${id}`, { method: 'DELETE', query: { keep_data: keepData } }),
  config: () => api<ModulesConfig>('/modules/config'),
  setConfig: (body: { safe_mode?: boolean; developer_mode?: boolean; trusted_keys?: ModuleTrustedKey[]; password?: string; code?: string }) =>
    api<ModulesConfig>('/modules/config', { method: 'PUT', body }),
  ui: () => api<{ safe_mode: boolean; data: ModuleUI[] }>('/modules/ui'),
}
