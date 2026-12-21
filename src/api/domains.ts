/** Domains plan, DNS checks and the list of addresses (Settings > Domains, setup wizard). */
import { api } from './client'
import type { DomainCheck, DomainDnsChange, DomainLink, DomainsPlan, DomainsView } from './types'

export const domainsApi = {
  get: () => api<DomainsView>('/domains'),
  save: (plan: DomainsPlan) => api<DomainsView>('/domains', { method: 'PUT', body: plan }),
  verify: () => api<{ data: DomainCheck[] }>('/domains/verify', { method: 'POST' }).then((r) => r.data),
  dns: (body: { ipv4?: string; ipv6?: string } = {}) =>
    api<{ data: DomainDnsChange[] }>('/domains/dns', { method: 'POST', body }).then((r) => r.data),
  links: () => api<{ data: DomainLink[] }>('/domains/links').then((r) => r.data),
  addExtra: (host: string) => api<DomainsView>('/domains/extra', { method: 'POST', body: { host } }),
  checkExtra: (host: string) => api<DomainsView>(`/domains/extra/${encodeURIComponent(host)}/check`, { method: 'POST' }),
  removeExtra: (host: string) => api<DomainsView>(`/domains/extra/${encodeURIComponent(host)}`, { method: 'DELETE' }),
}
