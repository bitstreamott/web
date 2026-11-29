/** Panel proxies (bs-edge): the servers that hide the control IP behind Cloudflare. */
import { api } from './client'
import type { PanelEdgeCreated, PanelEdgeDnsResult, PanelEdgeSettings, PanelEdgeView } from './types'

export const edgesApi = {
  list: () => api<PanelEdgeView>('/panel-edges'),
  create: (body: { name: string; ip?: string }) => api<PanelEdgeCreated>('/panel-edges', { body }),
  replace: (id: number, body: { name?: string; ip?: string } = {}) => api<PanelEdgeCreated>(`/panel-edges/${id}/replace`, { body }),
  remove: (id: number) => api<void>(`/panel-edges/${id}`, { method: 'DELETE' }),
  settings: (body: PanelEdgeSettings) => api<PanelEdgeView>('/panel-edges/settings', { method: 'PATCH', body }),
  lockdown: (enabled: boolean) => api<PanelEdgeView>('/panel-edges/lockdown', { body: { enabled, confirm: enabled } }),
  confirmLockdown: () => api<PanelEdgeView>('/panel-edges/lockdown/confirm', { method: 'POST' }),
  syncDns: () => api<PanelEdgeDnsResult>('/panel-edges/dns/sync', { method: 'POST' }),
}
