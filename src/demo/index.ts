/**
 * Demo mode backend (VITE_DEMO=true): answers api() calls from fixed data, no network.
 * Unknown GETs return an empty list envelope, mutations echo the body, so no page errors out.
 * ponytail: static data, writes are not kept. Add an in-memory store if a demo flow needs it.
 */
import pricing from './pricing.json'
import type { RequestOptions } from '@/api/client'
import { demoDashboard, demoGeo } from '@/pages/dashboard/demoData'
import * as c from './content'
import * as o from './ops'

type Row = Record<string, unknown>
const str = (v: unknown) => (typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean' ? String(v) : '')
const RESERVED = new Set(['page', 'per_page', 'sort', 'q', 'format'])

const collections: Record<string, readonly object[]> = {
  '/categories': c.categories,
  '/bouquets': c.bouquets,
  '/streams': c.streams,
  '/radios': c.radios,
  '/created-channels': c.createdChannels,
  '/movies': c.movies,
  '/series': c.series,
  '/nodes': o.nodes,
  '/lines': o.lines,
  '/connections': o.connections,
  '/history/connections': o.history,
  '/users': o.users,
  '/packages': o.packages,
  '/user-groups': o.groups,
  '/roles': o.groups,
  '/tickets': o.tickets,
}

function matches(row: Row, key: string, v: unknown): boolean {
  if (key === 'health') { const h = row.health as Row | undefined; return v === 'live' ? h?.state === 'running' || h?.state === 'fallback' : v === 'backup' ? h?.state === 'fallback' : h?.color === v }
  if (key === 'status' && v === 'online') return Number(row.active_connections) > 0
  if (key === 'status' && v === 'trial') return row.is_trial === true
  if (key === 'exp_after') return str(row.exp_date) >= String(v)
  if (key === 'exp_before') return str(row.exp_date) <= String(v)
  const f = row[key]
  if (f === undefined || (typeof f === 'object' && f !== null)) return true
  return str(f) === String(v)
}

function page(rows: readonly object[], q: RequestOptions['query'] = {}) {
  let out = rows as Row[]
  const text = typeof q.q === 'string' ? q.q.toLowerCase() : ''
  if (text) out = out.filter((r) => ['name', 'username', 'subject', 'content_name'].some((k) => str(r[k]).toLowerCase().includes(text)))
  for (const [k, v] of Object.entries(q)) if (!RESERVED.has(k) && v !== undefined && v !== null && v !== '') out = out.filter((r) => matches(r, k, v))
  const sort = typeof q.sort === 'string' ? q.sort : ''
  if (sort) {
    const key = sort.replace(/^-/, '')
    const dir = sort.startsWith('-') ? -1 : 1
    out = [...out].sort((a, b) => (str(a[key]) > str(b[key]) ? dir : -dir))
  }
  const per = Number(q.per_page ?? 25)
  const p = Number(q.page ?? 1)
  return { data: out.slice((p - 1) * per, p * per), meta: { page: p, per_page: per, total: out.length } }
}

const EMPTY = { data: [], meta: { page: 1, per_page: 25, total: 0 }, series: [], results: [], machines: [], points: [], checks: [] }

function get(path: string, q: RequestOptions['query'] = {}): unknown {
  const fixed: Record<string, () => unknown> = {
    '/dashboard': demoDashboard,
    '/stats/geo': demoGeo,
    '/dashboard/health': () => o.health,
    '/dashboard/stability': () => o.stability(Number(q.hours ?? 6)),
    '/dashboard/stability/outage': o.outage,
    '/dashboard/client-health': () => o.clientHealth(Number(q.hours ?? 6)),
    '/dashboard/machines': o.machineList,
    '/stats/cluster': () => o.clusterStats(String(q.range ?? '1h')),
    '/stats/summary': o.statsSummary,
    '/processes': () => ({ generated_at: new Date().toISOString(), machines: o.processMachines() }),
    '/settings': () => o.settings,
    '/store': o.store,
    '/modules': () => ({ data: [], safe_mode: false }),
    '/modules/notices': () => ({ data: [] }),
    '/modules/config': () => ({ safe_mode: false, safe_mode_env: false }),
    '/youtube': () => o.youtube,
    '/tmdb/settings': () => ({
      api_key_set: false,
      api_key_hint: null,
      key_type: null,
      key_checked: false,
      language: '',
      effective_language: 'pt-BR',
      auto_match: true,
      min_confidence: 0.85,
      attribution: 'This product uses the TMDB API but is not endorsed or certified by TMDB.',
    }),
    '/domains': () => ({
      plan: {
        admin_panel: 'panel.example.com',
        admin_api: '',
        reseller_panel: '',
        client_api: 'example.com',
        panel_hosting: 'control',
        client_api_on_admin_hosts: false,
        admin_proxied: true,
        client_proxied: true,
        kept_panel: [],
        kept_client: ['tv.example.com'],
        extra_hosts: [],
      },
      also_panel: ['panel.example.net'],
      also_client: ['example.net', 'tv.example.com'],
      nodes: [
        { id: 1, name: 'node-east-01', hosts: ['s1.example.com', 's1.example.net'], proxied: true, port: 443 },
        { id: 2, name: 'node-east-02', hosts: ['s2.example.com'], proxied: true, port: 443 },
      ],
      warnings: [],
      spa_origins: [],
    }),
    '/domains/verify': () => ({
      data: ['panel.example.com', 'example.com', 'panel.example.net', 'example.net', 'tv.example.com', 's1.example.com', 's1.example.net', 's2.example.com'].map((host) => ({
        role: host.startsWith('s') ? 'streaming' : host.startsWith('panel') ? 'admin_panel' : 'client_api',
        host,
        want: 'proxied',
        resolves: true,
        cloudflare: true,
        addresses: ['104.16.0.10'],
        status: 'ok',
      })),
    }),
    '/domains/dns': () => ({ data: [] }),
    '/domains/links': () => ({
      data: [
        { key: 'admin_panel', url: 'https://panel.example.com/' },
        { key: 'client_api', url: 'https://example.com' },
      ],
    }),
    '/cloudflare': () => ({
      token_set: true,
      token_hint: 'a1b2',
      zone_id: 'z1',
      zone_name: 'example.com',
      auto_sync: true,
      last_sync_at: new Date(Date.now() - 3_600_000).toISOString(),
      last_sync_error: null,
      accounts: [],
      domains: [
        { zone_id: 'z1', name: 'example.com', panel: true, servers: 'all', node_ids: [], account: '' },
        { zone_id: 'z2', name: 'example.net', panel: true, servers: 'some', node_ids: [1], account: '' },
      ],
    }),
    '/cloudflare/zones': () => ({
      data: ['example.com', 'example.net', 'example.org'].map((name, i) => ({ id: `z${i + 1}`, name, status: 'active', account: '' })),
    }),
    '/tools/vod-accounts': () => ({
      data: [
        {
          id: 1, dns: 'http://vod.example.com', enabled: true, reserve_mode: 'count', reserve_value: 50, check_minutes: 1, checked_at: new Date(Date.now() - 25_000).toISOString(), current_id: 2,
          accounts: ([['cinema01', 1964, 8], ['cinema02', 1210, 14], ['cinema03', 0, 0]] as const).map(([username, active_cons, opened], i) => ({
            id: i + 1, username, enabled: true, error: i === 2 ? 'expired' : '', active_cons, max_connections: 2000, opened,
            exp_date: new Date(Date.now() + (i === 2 ? -2 : 60 + i * 30) * 86_400_000).toISOString(), checked_at: new Date(Date.now() - 25_000).toISOString(),
          })),
          switches: [
            { at: new Date(Date.now() - 600_000).toISOString(), from: 'cinema01', to: 'cinema02', reason: 'full' },
            { at: new Date(Date.now() - 7_200_000).toISOString(), from: 'cinema02', to: 'cinema01', reason: 'back' },
          ],
        },
      ],
    }),
    '/tools/vod-accounts/sources': () => ({
      data: [{ dns: 'http://movies.example.net:8080', titles: 18_240, logins: [{ username: 'main', titles: 18_102 }, { username: 'backup', titles: 138 }] }],
    }),
    '/certificates': () => ({
      data: ['example.com', 'panel.example.com', 'example.net', 's1.example.com', 's2.example.com'].map((domain, i) => ({
        id: i + 1,
        domain,
        challenge: 'dns-01',
        status: 'valid',
        expires_at: new Date(Date.now() + (40 + i * 9) * 86_400_000).toISOString(),
      })),
    }),
    '/cloudflare/prepare': () => ({ connected: true, pending: [] }),
    '/legacy-api': () => ({
      enabled: true,
      urls: ['https://panel.example.com/'],
      actions: ['get_line', 'get_lines', 'create_line', 'edit_line', 'user_info', 'get_user'],
      scopes: ['lines:read', 'lines:write', 'users:read', 'users:write', 'catalog:read', 'streams:control', 'connections:read', 'connections:kill', 'epg:reload', 'logs:read', 'postgresql_query'].map((n) => ({
        name: `legacy:${n}`,
        description: n,
        native_scopes: [],
        admin_only: false,
        sensitive: n === 'postgresql_query',
      })),
    }),
    '/notices': () => ({ banned: null, expired: null, limit: null, offline: null }),
    '/notice-videos': () => ({ data: [] }),
    '/search': () => ({ lines: [], users: [], streams: [], movies: [], series: [] }),
    '/security/tailscale': () => ({ helper: true, installed: false, installing: false, connected: false, ips: [], panel_urls: [], you_on_tailscale: false, admin_only: false }),
    '/me': () => JSON.parse(sessionStorage.getItem('bs-demo-user') ?? 'null') as unknown,
  }
  if (fixed[path]) return fixed[path]()
  if (collections[path]) return page(collections[path], q)
  let m = /^\/dashboard\/stability\/(\d+)$/.exec(path)
  if (m) return o.diagnosis(Number(m[1]))
  m = /^\/dashboard\/client-health\/(\d+)$/.exec(path)
  if (m) return o.clientDiagnosis(Number(m[1]))
  if (/^\/epg\/channels\/\d+\/programmes$/.test(path)) return c.programmes()
  if (/^\/nodes\/\d+\/programs$/.test(path)) return o.programs
  if (path === '/tools/pricing') return pricing
  if (path === '/tools/pricing/news') return { unread: true }
  if (/^\/lines\/\d+\/usage$/.test(path)) return o.lineUsage()
  if (/^\/tools\/vod-accounts\/\d+\/accounts\/\d+\/users$/.test(path)) {
    const data = o.lines.slice(0, 10).map((l, i) => ({ line_id: l.id, username: l.username, owner: 'reseller01', connections: Math.max(1, 9 - i * 2), open: Math.max(1, 9 - i * 2) + (i % 3), ips: Math.max(1, 4 - i), max_connections: i === 3 ? 0 : 12 }))
    return { data, connections: 61, lines: 34, open: 88 }
  }
  m = /^\/nodes\/(\d+)\/streams$/.exec(path)
  if (m) return page(c.nodeStreams(Number(m[1])), q)
  m = /^\/series\/(\d+)\/seasons$/.exec(path)
  if (m) return { data: c.seasonsOf(Number(m[1])) }
  m = /^\/series\/(\d+)\/episodes$/.exec(path)
  if (m) return page(c.episodesOf(Number(m[1])), q)
  if (/^\/bouquets\/membership\//.test(path)) return { bouquet_ids: [1] }
  m = /^\/bouquets\/(\d+)\/items$/.exec(path)
  if (m) return c.bouquetItems.get(Number(m[1])) ?? { live: [], radio: [], movies: [], series: [] }
  m = /^(.*)\/(\d+)$/.exec(path)
  const coll = m && collections[m[1] as string]
  if (coll) return coll.find((x) => (x as Row).id === Number(m?.[2])) ?? EMPTY
  return EMPTY
}

export function demoApi<T>(path: string, opts: RequestOptions): Promise<T> {
  const method = opts.method ?? (opts.body === undefined ? 'GET' : 'POST')
  if (method === 'GET') return Promise.resolve(get(path, opts.query) as T)
  if (method === 'DELETE') return Promise.resolve(undefined as T)
  const current = get(path, opts.query)
  const body = opts.body instanceof FormData ? {} : (opts.body as object | undefined)
  // A create in a list answers with an id, like the server does.
  const list = current === EMPTY || (typeof current === 'object' && current !== null && 'meta' in current)
  if (method === 'POST' && list) return Promise.resolve({ id: 90000 + Math.floor(Math.random() * 9999), ...body } as T)
  return Promise.resolve({ ...(current === EMPTY ? {} : (current as object)), ...body } as T)
}
