/** Costs and prices (Tools > Pricing). */
import { api } from './client'
import type { Pricing, PricingInputs } from './types'

const base = '/tools/pricing'
export const pricingApi = {
  get: () => api<Pricing>(base),
  save: (body: PricingInputs) => api<Pricing>(base, { method: 'PUT', body }),
  recalculate: () => api<Pricing>(`${base}/recalculate`, { method: 'POST' }),
  news: () => api<{ unread: boolean }>(`${base}/news`),
  seen: () => api<void>(`${base}/seen`, { method: 'POST' }),
}
