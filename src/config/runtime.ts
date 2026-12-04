import { BASE } from '@/config/base'
import { setApiBase } from '@/api/client'
import { setDocsUrl } from '@/config/docs'

/**
 * Runtime config: an optional config.json next to index.html, so one build runs anywhere.
 * Served by bs-control it is absent (404) and the build defaults apply. On Cloudflare Pages
 * or any static host, write it at deploy time:
 *
 *   { "apiBase": "https://api.example.com/api/v1", "docsUrl": "https://docs.example.com" }
 *
 * The API must list the panel origin in http.spa_origins and be on the same site
 * (panel.example.com and api.example.com), or the login cookie cannot work.
 */
export interface RuntimeConfig {
  apiBase?: string
  docsUrl?: string
}

export async function loadRuntimeConfig(): Promise<void> {
  try {
    const res = await fetch(`${BASE}config.json`, { cache: 'no-cache', credentials: 'omit' })
    if (!res.ok || !res.headers.get('content-type')?.includes('json')) return
    const c = (await res.json()) as RuntimeConfig
    if (typeof c.apiBase === 'string' && c.apiBase) setApiBase(c.apiBase)
    if (typeof c.docsUrl === 'string' && c.docsUrl) setDocsUrl(c.docsUrl)
  } catch {
    // no config.json: build defaults
  }
}
