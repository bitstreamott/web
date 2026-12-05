import { api, API_BASE } from './client'
import type { Branding, BrandingUpdate } from './types'

export type BrandAsset = 'logo' | 'mark' | 'background'

export const brandingApi = {
  /** Public: the login screen reads it before anyone signs in. */
  get: () => api<Branding>('/branding', { noRefresh: true }),
  update: (body: BrandingUpdate) => api<Branding>('/branding', { method: 'PATCH', body }),
  upload: (kind: BrandAsset, file: File) => {
    const body = new FormData()
    body.append('file', file)
    return api<Branding>(`/branding/assets/${kind}`, { method: 'PUT', body })
  },
  remove: (kind: BrandAsset) => api<void>(`/branding/assets/${kind}`, { method: 'DELETE' }),
}

/** The server gives asset URLs relative to the panel ("api/v1/..."); the API may live elsewhere in dev. */
export function assetUrl(url?: string) {
  return url ? API_BASE + url.replace(/^api\/v1/, '') : ''
}
