import { api, ApiError, API_BASE, authHeaders } from './client'
import type { components } from './schema'

type S = components['schemas']
export type NoticeReason = S['NoticeReason']
export type NoticeChoice = S['NoticeChoice']
export type NoticeChoices = S['NoticeChoices']
export type NoticeVideo = S['NoticeVideo']
export const REASONS: NoticeReason[] = ['banned', 'expired', 'limit', 'offline']

export interface NoticeDraw {
  name: string
  design: S['NoticeDesign']
  fields: object
  back: Blob
  motion: Blob
  front: Blob
}

export const noticesApi = {
  get: () => api<NoticeChoices>('/notices'),
  update: (body: NoticeChoices) => api<NoticeChoices>('/notices', { method: 'PATCH', body }),
  videos: () => api<{ data: NoticeVideo[] }>('/notice-videos').then((r) => r.data),
  draw: (d: NoticeDraw, id?: number) => {
    const body = new FormData()
    body.append('name', d.name)
    body.append('design', JSON.stringify(d.design))
    body.append('fields', JSON.stringify(d.fields))
    for (const k of ['back', 'motion', 'front'] as const) body.append(k, d[k], `${k}.png`)
    return api<NoticeVideo>(id ? `/notice-videos/${id}` : '/notice-videos', { method: id ? 'PUT' : 'POST', body })
  },
  rename: (id: number, name: string) => api<NoticeVideo>(`/notice-videos/${id}`, { method: 'PATCH', body: { name } }),
  remove: (id: number) => api<void>(`/notice-videos/${id}`, { method: 'DELETE' }),
  retry: (id: number) => api<NoticeVideo>(`/notice-videos/${id}/retry`, { method: 'POST' }),
  /** The MP4 of a stored video, or of the built-in one of a reason. */
  file: (v: number | NoticeReason) => api<Blob>(typeof v === 'number' ? `/notice-videos/${v}/file` : `/notice-videos/defaults/${v}/file`, { blob: true }),
  /** XMLHttpRequest, because fetch cannot tell how much was sent. */
  async upload(name: string, file: File, onProgress: (percent: number) => void): Promise<NoticeVideo> {
    const headers = await authHeaders()
    const body = new FormData()
    body.append('name', name)
    body.append('file', file)
    return new Promise((done, fail) => {
      const x = new XMLHttpRequest()
      x.open('POST', `${API_BASE}/notice-videos/upload`)
      for (const [k, v] of Object.entries(headers)) x.setRequestHeader(k, v)
      x.withCredentials = true
      x.responseType = 'json'
      x.upload.onprogress = (e) => e.lengthComputable && onProgress(Math.round((e.loaded / e.total) * 100))
      x.onerror = () => fail(new ApiError(0, 'network_error', 'network'))
      x.onload = () => {
        const err = (x.response as { error?: { code?: string; message?: string } } | null)?.error
        if (x.status < 300) done(x.response as NoticeVideo)
        else fail(new ApiError(x.status, x.status === 413 ? 'file_too_large' : (err?.code ?? `http_${x.status}`), err?.message ?? ''))
      }
      x.send(body)
    })
  },
}
