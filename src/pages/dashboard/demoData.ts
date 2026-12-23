/**
 * Fixed numbers for demo mode (no backend). Seeded, so screenshots look the same on every reload.
 * Shapes are the real API types, so the dashboard code path is the same as production.
 */
import type { Dashboard, GeoData, TimePoint } from '@/api/types'

function rng(seed: number) {
  return () => {
    seed = (seed * 16807) % 2147483647
    return (seed - 1) / 2147483646
  }
}

/** Evening peak shape (Brazil prime time around 21:00). */
function daily(hour: number) {
  const d = (h: number) => Math.min(Math.abs(hour - h), 24 - Math.abs(hour - h))
  return 0.35 + 0.65 * Math.exp(-(d(21) ** 2) / 18) + 0.15 * Math.exp(-(d(13) ** 2) / 8)
}

function series(scale: number, seed: number): TimePoint[] {
  const r = rng(seed)
  const step = 5 * 60_000
  const end = Math.floor(Date.now() / step) * step
  return Array.from({ length: 288 }, (_, i) => {
    const ts = end - (287 - i) * step
    const d = new Date(ts)
    return { t: d.toISOString(), v: Math.round(scale * daily(d.getHours() + d.getMinutes() / 60) * (0.94 + r() * 0.12)) }
  })
}

const iso = (ms: number) => new Date(Date.now() + ms).toISOString()
const line = (id: number, username: string, expMs: number, trial = false, online = 0) => ({
  id,
  username,
  status: 'active' as const,
  banned: false,
  is_trial: trial,
  owner: { id: 2, username: 'juliana', role: 'reseller' as const },
  active_connections: online,
  max_connections: 2,
  last_ip: null,
  last_activity_at: null,
  created_at: iso(-30 * 86400_000),
  updated_at: iso(-86400_000),
  exp_date: iso(expMs),
  is_restreamer: false,
  enabled: true,
  live_format: 'default' as const,
})

export function demoDashboard(): Dashboard {
  return {
    generated_at: new Date().toISOString(),
    totals: {
      lines: 5230,
      lines_active: 4810,
      lines_expiring_7d: 128,
      lines_trial: 40,
      connections: 4218,
      online_lines: 3980,
      streams: 900,
      streams_running: 862,
      streams_error: 2,
      nodes_online: 4,
      nodes_total: 5,
      open_tickets: 3,
    },
    bandwidth_now: { tx_mbps: 7420, rx_mbps: 1210 },
    connections_24h: series(4400, 7),
    bandwidth_24h: series(7600, 11),
    nodes: [
      { id: 1, name: 'node-sp-1', status: 'online', cpu_pct: 46, mem_pct: 58, tx_mbps: 2310, clients: 1302 },
      { id: 2, name: 'node-sp-2', status: 'online', cpu_pct: 91, mem_pct: 74, tx_mbps: 1780, clients: 1011 },
      { id: 3, name: 'node-rj-1', status: 'online', cpu_pct: 38, mem_pct: 41, tx_mbps: 1400, clients: 806 },
      { id: 4, name: 'node-fra-1', status: 'online', cpu_pct: 12, mem_pct: 22, tx_mbps: 1120, clients: 633 },
      { id: 5, name: 'node-mia-1', status: 'offline', cpu_pct: 0, mem_pct: 0, tx_mbps: 0, clients: 0 },
    ],
    top_streams: [
      { stream_id: 101, name: 'Sports HD 1', clients: 611 },
      { stream_id: 214, name: 'News 24', clients: 402 },
      { stream_id: 118, name: 'Movies Prime', clients: 355 },
      { stream_id: 305, name: 'Kids Fun', clients: 248 },
      { stream_id: 412, name: 'Music Hits', clients: 166 },
    ],
    problem_streams: [
      { stream_id: 120, name: 'Sports HD 2', color: 'red', reason: 'Source 2 stopped sending data.' },
      { stream_id: 133, name: 'Docs World', color: 'yellow', reason: 'Running on a backup source.' },
    ],
    countries: [],
    expiring_lines: [line(812, 'carlos4821', 26 * 3600_000, false, 1), line(813, 'ana_tv', 3 * 3600_000, true), line(814, 'marcos77', 2.5 * 86400_000)],
    alerts: [{ severity: 'critical', message: 'Node node-mia-1 offline for 4 minutes', link: '/nodes/5' }],
  }
}

export function demoGeo(): GeoData {
  const c: [string, number][] = [
    ['BR', 2861], ['PT', 412], ['US', 318], ['AR', 166], ['ES', 121], ['MX', 94], ['CO', 71], ['DE', 52], ['GB', 41], ['CL', 33],
  ]
  return { countries: c.map(([country_code, connections]) => ({ country_code, connections })), points: [] }
}
