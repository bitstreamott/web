/** Several logins of one VOD provider (Tools > VOD multi account). */
import { api } from './client'
import type { VodAccountUsers, VodPool, VodSource } from './types'

const base = '/tools/vod-accounts'
export type VodRule = Pick<VodPool, 'reserve_mode' | 'reserve_value' | 'check_minutes'>

export const vodAccountsApi = {
  list: () => api<{ data: VodPool[] }>(base).then((r) => r.data),
  sources: () => api<{ data: VodSource[] }>(`${base}/sources`).then((r) => r.data),
  create: (body: { dns: string; username: string; password?: string } & VodRule) => api<VodPool>(base, { method: 'POST', body }),
  update: (id: number, body: Partial<VodRule> & { enabled?: boolean; order?: number[] }) => api<VodPool>(`${base}/${id}`, { method: 'PATCH', body }),
  remove: (id: number) => api<void>(`${base}/${id}`, { method: 'DELETE' }),
  check: (id: number) => api<VodPool>(`${base}/${id}/check`, { method: 'POST' }),
  users: (id: number, account: number) => api<VodAccountUsers>(`${base}/${id}/accounts/${account}/users`),
  addAccount: (id: number, body: { username: string; password: string; force?: boolean }) => api<VodPool>(`${base}/${id}/accounts`, { method: 'POST', body }),
  updateAccount: (id: number, account: number, body: { enabled?: boolean; password?: string }) =>
    api<VodPool>(`${base}/${id}/accounts/${account}`, { method: 'PATCH', body }),
  removeAccount: (id: number, account: number) => api<VodPool>(`${base}/${id}/accounts/${account}`, { method: 'DELETE' }),
}
