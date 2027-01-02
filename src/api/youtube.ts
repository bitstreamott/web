import { api } from './client'
import type { components } from './schema'

export type YouTube = components['schemas']['YouTube']
export type YouTubeServer = components['schemas']['YouTubeServer']
export type YouTubeTest = components['schemas']['YouTubeTest']
/** Only what changes. Cookies and the proxy login are write only. */
export interface YouTubeUpdate {
  enabled?: boolean
  auto_update?: boolean
  max_height?: number
  proxy?: string
  cookies?: string | null
}

export const youtubeApi = {
  get: () => api<YouTube>('/youtube'),
  update: (body: YouTubeUpdate) => api<YouTube>('/youtube', { method: 'PATCH', body }),
  updateServers: (node_ids: number[]) => api<{ node_ids: number[] }>('/youtube/update', { body: { node_ids } }),
  test: (url: string, node_id: number) => api<YouTubeTest>('/youtube/test', { body: { url, node_id } }),
  setCookies: (id: number, cookies: string) => api<void>(`/nodes/${id}/youtube-cookies`, { method: 'PUT', body: { cookies } }),
  removeCookies: (id: number) => api<void>(`/nodes/${id}/youtube-cookies`, { method: 'DELETE' }),
}

/** A link of YouTube: the server opens it with yt-dlp (core playlist.IsYouTube). */
export const isYouTube = (url?: string) => /^https?:\/\/(youtu\.be|([a-z0-9-]+\.)*youtube\.com)(:\d+)?\/[^/?#]/i.test((url ?? '').trim())
