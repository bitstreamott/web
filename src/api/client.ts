/**
 * The only place that talks HTTP to the backend.
 *
 * - Base URL from VITE_API_BASE (default "/api/v1", proxied to :2082 in dev), or at runtime from
 *   config.json next to index.html (see config/runtime.ts), so one build works on any host.
 * - Access token lives in memory only. The refresh token is an httpOnly cookie
 *   the browser sends to POST /auth/refresh (credentials: 'include').
 * - Every request sends X-Requested-With. The backend rejects cookie-authenticated
 *   requests without it, which blocks plain cross-site form posts (CSRF).
 * - A 401 triggers one shared refresh and one retry. If refresh fails, the
 *   session-expired handler runs (auth store sends the user to /login).
 * - Refresh is single-flight across tabs too: a Web Lock serializes it and a
 *   BroadcastChannel hands the new access token to the other tabs, so they
 *   never present the same refresh cookie twice. A 429 waits Retry-After and
 *   tries again; only a real rejection ends the session.
 * - Errors use the envelope {"error":{"code","message"}} and become ApiError.
 */

import { BASE } from '@/config/base'

export let API_BASE = (import.meta.env.VITE_API_BASE || `${BASE}api/v1`).replace(/\/$/, '')

/** Runtime override (config.json). Call before the first request. */
export function setApiBase(base: string) {
  API_BASE = base.replace(/\/$/, '')
}

export class ApiError extends Error {
  readonly status: number
  readonly code: string
  readonly details: unknown

  constructor(status: number, code: string, message: string, details?: unknown) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.code = code
    this.details = details
  }
}

export interface TokenResponse {
  access_token: string
  /** seconds */
  expires_in: number
}

type Query = Record<string, string | number | boolean | null | undefined | (string | number)[]>

export interface RequestOptions {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE'
  body?: unknown
  query?: Query
  signal?: AbortSignal
  headers?: Record<string, string>
  /** Skip the 401 -> refresh -> retry dance (used by the auth endpoints themselves). */
  noRefresh?: boolean
  /** Return the body as a Blob (file downloads). */
  blob?: boolean
}

let accessToken: string | null = null
/** The last token response and when its access token stops working (ms epoch). */
let current: { data: TokenResponse; expiresAt: number; at: number } | null = null
let refreshing: Promise<TokenResponse | null> | null = null
const channel = typeof BroadcastChannel === 'undefined' ? null : new BroadcastChannel('bs-auth')

type AuthMessage = { type: 'ask' } | { type: 'token'; data: TokenResponse }
let onSessionExpired: () => void = () => {}
let onTokenRefreshed: (t: TokenResponse) => void = () => {}
let onTwoFactorRequired: () => void = () => {}
let onPasswordRequired: () => void = () => {}

export function setAccessToken(token: string | null) {
  accessToken = token
  if (token === null) current = null
}

export function hasAccessToken() {
  return accessToken !== null
}

/** The in-memory token with its remaining lifetime, if it is still good for `minSeconds`. */
function liveToken(minSeconds = 5): TokenResponse | null {
  if (!current || accessToken !== current.data.access_token) return null
  const left = Math.floor((current.expiresAt - Date.now()) / 1000)
  return left > minSeconds ? { ...current.data, expires_in: left } : null
}

/** Remember a token from login, refresh or another tab. */
export function adoptToken(data: TokenResponse, share = true) {
  accessToken = data.access_token
  current = { data, expiresAt: Date.now() + data.expires_in * 1000, at: Date.now() }
  if (share) channel?.postMessage({ type: 'token', data } satisfies AuthMessage)
}

channel?.addEventListener('message', (e: MessageEvent<AuthMessage>) => {
  const m = e.data
  if (m.type === 'ask') {
    const t = liveToken(30)
    if (t) channel.postMessage({ type: 'token', data: t } satisfies AuthMessage)
  } else if (m.type === 'token' && (accessToken !== null || refreshing || asking)) {
    // Only tabs that are signed in (or signing in) adopt it; a signed-out tab stays out.
    adoptToken(m.data, false)
    onTokenRefreshed(liveToken(0) ?? m.data)
  }
})

let asking = false

/**
 * Page load: the access token is gone with the old page. Ask the other open
 * tabs first (one round trip on the channel), and refresh only if none has a
 * live token. Resolves null when the session is gone.
 */
export async function restoreSession(): Promise<TokenResponse | null> {
  const mine = liveToken()
  if (mine) return mine
  if (channel) {
    asking = true
    channel.postMessage({ type: 'ask' } satisfies AuthMessage)
    await new Promise((r) => setTimeout(r, 150))
    asking = false
    const peer = liveToken()
    if (peer) return peer
  }
  return refreshSession()
}

export function configureSession(handlers: {
  onExpired: () => void
  onRefreshed: (t: TokenResponse) => void
  /** 403 2fa_enrollment_required: the account must turn on 2FA before anything else works. */
  onTwoFactorRequired: () => void
  /** 403 password_change_required: the account must choose a new password first. */
  onPasswordRequired: () => void
}) {
  onSessionExpired = handlers.onExpired
  onTokenRefreshed = handlers.onRefreshed
  onTwoFactorRequired = handlers.onTwoFactorRequired
  onPasswordRequired = handlers.onPasswordRequired
}

function buildUrl(path: string, query?: Query): string {
  const url = API_BASE + (path.startsWith('/') ? path : `/${path}`)
  if (!query) return url
  const params = new URLSearchParams()
  for (const [k, v] of Object.entries(query)) {
    if (v === undefined || v === null || v === '') continue
    if (Array.isArray(v)) v.forEach((x) => params.append(k, String(x)))
    else params.append(k, String(v))
  }
  const qs = params.toString()
  return qs ? `${url}?${qs}` : url
}

async function toApiError(res: Response): Promise<ApiError> {
  let code = `http_${res.status}`
  let message = res.statusText
  let details: unknown
  try {
    const data = (await res.json()) as { error?: { code?: string; message?: string; details?: unknown } }
    if (data.error) {
      code = data.error.code ?? code
      message = data.error.message ?? message
      details = data.error.details
    }
  } catch {
    // not JSON, keep the HTTP status
  }
  return new ApiError(res.status, code, message, details)
}

async function send(path: string, opts: RequestOptions): Promise<Response> {
  const headers: Record<string, string> = {
    Accept: 'application/json',
    'X-Requested-With': 'XMLHttpRequest',
    ...opts.headers,
  }
  if (accessToken) headers.Authorization = `Bearer ${accessToken}`
  let body: BodyInit | undefined
  if (opts.body instanceof FormData) body = opts.body
  else if (opts.body !== undefined) {
    headers['Content-Type'] = 'application/json'
    body = JSON.stringify(opts.body)
  }
  try {
    return await fetch(buildUrl(path, opts.query), {
      method: opts.method ?? (opts.body === undefined ? 'GET' : 'POST'),
      headers,
      body,
      signal: opts.signal,
      credentials: 'include',
    })
  } catch (e) {
    if (e instanceof DOMException && e.name === 'AbortError') throw e
    throw new ApiError(0, 'network_error', String(e))
  }
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

/** Runs fn while holding a lock shared by every tab of this origin (Web Locks), or directly if unsupported. */
function crossTab<T>(fn: () => Promise<T>): Promise<T> {
  const locks = typeof navigator !== 'undefined' ? navigator.locks : undefined
  return locks ? locks.request('bs-auth-refresh', fn) : fn()
}

/**
 * POST /auth/refresh, single-flight: callers in this tab share one promise and
 * tabs take turns through a lock. A tab that waited for the lock uses the token
 * the previous holder broadcast instead of refreshing again.
 * Resolves null when the server rejects the session. Network errors, 5xx and a
 * 429 that keeps coming throw an ApiError: the session may still be fine.
 */
export function refreshSession(): Promise<TokenResponse | null> {
  const asked = Date.now()
  refreshing ??= crossTab(async () => {
    if (current && current.at > asked && liveToken()) return liveToken()
    for (let attempt = 0; ; attempt++) {
      const res = await send('/auth/refresh', { method: 'POST', noRefresh: true })
      if (res.ok) {
        const data = (await res.json()) as TokenResponse
        adoptToken(data)
        onTokenRefreshed(data)
        return data
      }
      if (res.status === 429 && attempt < 3) {
        const wait = Number(res.headers.get('Retry-After'))
        await sleep(Math.min(Number.isFinite(wait) && wait > 0 ? wait : 5, 60) * 1000)
        continue
      }
      if (res.status === 429 || res.status >= 500) throw await toApiError(res)
      return null
    }
  }).finally(() => {
    refreshing = null
  })
  return refreshing
}

/** Headers for a request made outside api() (the video player), with a token that is still good. */
export async function authHeaders(): Promise<Record<string, string>> {
  if (import.meta.env.VITE_DEMO !== 'true' && !liveToken(30)) await refreshSession()
  return { 'X-Requested-With': 'XMLHttpRequest', ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}) }
}

export async function api<T = unknown>(path: string, opts: RequestOptions = {}): Promise<T> {
  // Demo build only: fake data, no network. The condition is static, so other builds drop it.
  if (import.meta.env.VITE_DEMO === 'true') return (await import('@/demo')).demoApi<T>(path, opts)
  let res = await send(path, opts)
  if (res.status === 401 && !opts.noRefresh) {
    const refreshed = await refreshSession()
    if (!refreshed) {
      accessToken = null
      onSessionExpired()
      throw new ApiError(401, 'session_expired', 'Session expired')
    }
    res = await send(path, opts)
  }
  if (!res.ok) {
    const err = await toApiError(res)
    if (err.code === '2fa_enrollment_required') onTwoFactorRequired()
    if (err.code === 'password_change_required') onPasswordRequired()
    throw err
  }
  if (res.status === 204) return undefined as T
  if (opts.blob) return (await res.blob()) as T
  const type = res.headers.get('Content-Type') ?? ''
  return (type.includes('json') ? await res.json() : await res.text()) as T
}

/** Paginated list envelope used by every list endpoint. */
export interface Page<T> {
  data: T[]
  meta: { page: number; per_page: number; total: number }
}

/** Standard list query: page is 1-based, sort is "field" or "-field". */
export interface ListParams {
  page?: number
  per_page?: number
  sort?: string
  q?: string
  [filter: string]: string | number | boolean | undefined | null | (string | number)[]
}

/**
 * POST that answers with server-sent events (the logs AI). Same auth, refresh
 * and error envelope as api(); onEvent gets each event name and its parsed JSON.
 */
export async function apiStream(
  path: string,
  opts: RequestOptions,
  onEvent: (event: string, data: unknown) => void,
): Promise<void> {
  const o = { ...opts, headers: { ...opts.headers, Accept: 'text/event-stream' } }
  let res = await send(path, o)
  if (res.status === 401) {
    if (!(await refreshSession())) {
      accessToken = null
      onSessionExpired()
      throw new ApiError(401, 'session_expired', 'Session expired')
    }
    res = await send(path, o)
  }
  if (!res.ok) throw await toApiError(res)
  if (!res.body) return
  const reader = res.body.pipeThrough(new TextDecoderStream()).getReader()
  let buf = ''
  for (;;) {
    const { value, done } = await reader.read()
    if (done) break
    buf += value
    let i: number
    while ((i = buf.indexOf('\n\n')) >= 0) {
      const block = buf.slice(0, i)
      buf = buf.slice(i + 2)
      let name = 'message'
      let data = ''
      for (const line of block.split('\n')) {
        if (line.startsWith('event: ')) name = line.slice(7)
        else if (line.startsWith('data: ')) data += line.slice(6)
      }
      try {
        onEvent(name, data ? JSON.parse(data) : null)
      } catch {
        // a malformed event is skipped, the stream goes on
      }
    }
  }
}

/** POST that answers with NDJSON (setup steps): onLine gets each parsed line. No session needed. */
export async function apiLines(path: string, opts: RequestOptions, onLine: (data: unknown) => void): Promise<void> {
  const res = await send(path, { ...opts, headers: { ...opts.headers, Accept: 'application/x-ndjson' } })
  if (!res.ok) throw await toApiError(res)
  if (!res.body) return
  const reader = res.body.pipeThrough(new TextDecoderStream()).getReader()
  let buf = ''
  for (;;) {
    const { value, done } = await reader.read()
    if (done) break
    buf += value
    let i: number
    while ((i = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, i).trim()
      buf = buf.slice(i + 1)
      if (!line) continue
      try {
        onLine(JSON.parse(line))
      } catch {
        // a malformed line is skipped
      }
    }
  }
}
