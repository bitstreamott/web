/**
 * Demo operations data: nodes, processes, machines, lines, connections, history,
 * resellers, packages, groups, tickets and settings. IPs are documentation ranges, hosts are example.com.
 */
import type { YouTube } from '@/api/youtube'
import type {
  NodePrograms,
  ChannelDiagnosis,
  ChannelOutage,
  ChannelStability, ClientDiagnosis, ClientHealth, StuckClient,
  ClusterStats,
  Store,
  Connection,
  HistorySession,
  HostProcess,
  Line,
  Machine,
  MachineList,
  Node,
  Package,
  PanelUser,
  ProcessMachine,
  ServiceHealth,
  Settings,
  StatsSummary,
  Ticket,
  UnstableChannel,
  UserBrief,
  UserGroup,
} from '@/api/types'
import { episodesOf, movies, nodeStreams, series, streams } from './content'
import { DAY, HOUR, iso, MIN, pick, rng } from './util'

const r = rng(42)
const GB = 1024 ** 3

// Nodes: two streaming nodes, one proxy, one node offline.
const NODE_DEFS: [number, string, Node['status'], Node['role'], string, number][] = [
  [1, 'node-east-01', 'online', 'node', '203.0.113.11', 16],
  [2, 'node-east-02', 'online', 'node', '203.0.113.12', 16],
  [3, 'proxy-west-01', 'online', 'proxy', '198.51.100.21', 8],
  [4, 'node-south-01', 'offline', 'node', '198.51.100.31', 8],
]

export const nodes: Node[] = NODE_DEFS.map(([id, name, status, role, ip, cores]) => {
  const online = status === 'online'
  const running = role === 'node' ? nodeStreams(id).filter((s) => s.stats.state === 'running') : []
  const clients = running.reduce((a, s) => a + (s.stats.clients ?? 0), 0)
  return {
    id,
    name,
    hostname: `${name}.example.com`,
    status,
    role,
    public_host: `${name}.example.com`,
    public_ipv4: ip,
    http_port: 80,
    https_port: 443,
    delivery_mode: 'redirect',
    admin_status: 'active',
    enabled: true,
    weight: 10,
    max_clients: 2000,
    ffmpeg_version: '7.1',
    ffmpeg_versions: ['4.4', '6.1', '7.1'],
    is_storage: id === 1,
    allow_internal_sources: false,
    require_proxy: false,
    proxy_backends: role === 'proxy' ? [1, 2] : [],
    cert_fingerprint: 'SHA256:3f9a0c6e1b7d4e2f8a5c9b0d1e2f3a4b',
    agent_version: '1.4.2',
    proto: 3,
    cpu_cores: cores,
    mem_bytes: cores * 2 * GB,
    last_seen_at: online ? iso(-5_000) : iso(-3 * HOUR),
    live: online
      ? {
          cpu_pct: Math.round(18 + r() * 40),
          mem_pct: Math.round(30 + r() * 35),
          load1: Math.round(r() * 40) / 10 + 0.5,
          disk_pct: Math.round(35 + r() * 30),
          rx_mbps: Math.round(role === 'proxy' ? 600 : 120 + r() * 80),
          tx_mbps: Math.round(role === 'proxy' ? 640 : clients * 4.2),
          clients: role === 'proxy' ? 180 : clients,
          streams_running: running.length,
          streams_error: role === 'node' ? nodeStreams(id).filter((s) => s.stats.state === 'error').length : 0,
          uptime_s: Math.round((12 + r() * 40) * DAY / 1000),
          updated_at: iso(-5_000),
        }
      : null,
    // One server in the middle of a gradual update, one with a new version waiting.
    update: online && role === 'node' && id <= 2
      ? {
          state: id === 1 ? 'draining' : 'ready',
          online: true,
          from_version: '1.4.2',
          to_version: '1.5.0',
          viewers: clients,
          viewers_new: id === 1 ? Math.round(clients * 0.7) : 0,
          viewers_old: id === 1 ? clients - Math.round(clients * 0.7) : clients,
          channels_old: id === 1 ? 6 : 0,
          started_at: id === 1 ? iso(-2 * HOUR) : null,
          finish_at: id === 1 ? iso(6 * HOUR) : null,
          timezone: 'America/Sao_Paulo',
          error: '',
        }
      : null,
    created_at: iso(-120 * DAY),
    updated_at: iso(-DAY),
  }
})

// Processes (GET /processes): the panel machine plus every online node.
const proc = (pid: number, name: string, cmd: string, cpu: number, memMb: number, role: HostProcess['role'] = null, stream_id: number | null = null, user = 'bitstream'): HostProcess => ({
  pid,
  ppid: 1,
  user,
  name,
  cmd,
  cpu_pct: cpu,
  mem_bytes: memMb * 1024 * 1024,
  mem_pct: Math.round((memMb / 32768) * 1000) / 10,
  state: 'running',
  started_at: iso(-(3 + (pid % 9)) * DAY),
  read_bps: null,
  write_bps: null,
  role,
  stream_id,
  ghost: false,
  killable: false,
})

const base = [proc(1, 'systemd', '/sbin/init', 0.1, 12, null, null, 'root'), proc(712, 'sshd', '/usr/sbin/sshd -D', 0, 8, null, null, 'root')]

export function processMachines(): ProcessMachine[] {
  const control: ProcessMachine = {
    id: 'control',
    name: 'panel.example.com',
    roles: ['control'],
    node_ids: [],
    online: true,
    status: 'online',
    full: true,
    mem_total: 16 * GB,
    processes: [
      ...base,
      proc(1201, 'bs-control', '/opt/bitstream/bin/bs-control', 4.2, 310, 'bs-control'),
      proc(1302, 'postgres', 'postgres: bitstream bitstream [local]', 2.1, 640, null, null, 'postgres'),
      proc(1350, 'redis-server', 'redis-server 127.0.0.1:6379', 0.8, 120, null, null, 'redis'),
    ],
  }
  const machines = nodes
    .filter((n) => n.status === 'online')
    .map((n): ProcessMachine => ({
      id: `node-${n.id}`,
      name: n.hostname,
      roles: [n.role],
      node_ids: [n.id],
      online: true,
      status: 'online',
      full: true,
      mem_total: n.mem_bytes ?? 16 * GB,
      processes: [
        ...base,
        proc(1400 + n.id, 'bs-node', '/opt/bitstream/bin/bs-node', 3.4, 180, n.role === 'proxy' ? 'bs-edge' : 'bs-node'),
        ...nodeStreams(n.id)
          .filter((s) => s.stats.pid)
          .map((s) => proc(s.stats.pid ?? 0, 'ffmpeg', `ffmpeg -i <source> -c copy -f mpegts pipe:1`, s.stats.cpu_pct ?? 1, Math.round((s.stats.mem_bytes ?? 0) / 1024 / 1024), 'ffmpeg', s.stream_id ?? null)),
        // A ghost left by a crash: no channel, not a child of bs-node.
        ...(n.id === nodes[0]?.id ? [{ ...proc(48213, 'ffmpeg', 'ffmpeg -i http://old-source -c copy -f mpegts pipe:1', 6.5, 90), ghost: true, killable: true }] : []),
      ],
    }))
  return [control, ...machines]
}

// Dashboard machine tiles and the cluster chart.
function wave(seed: number, n: number, base: number, spread: number) {
  const w = rng(seed)
  return Array.from({ length: n }, (_, i) => Math.max(0, Math.round((base + Math.sin(i / 7) * spread * 0.5 + (w() - 0.5) * spread) * 10) / 10))
}

export function machineList(): MachineList {
  const N = 60
  const ts = Array.from({ length: N }, (_, i) => iso(-(N - 1 - i) * MIN))
  const machine = (kind: Machine['kind'], id: string, name: string, online: boolean, seed: number, link: string | null, conns: number, tx: number): Machine => {
    const cpu = wave(seed, N, 25 + (seed % 20), 14)
    const mem = wave(seed + 1, N, 45, 6)
    const c = wave(seed + 2, N, conns, conns * 0.1)
    const t = wave(seed + 3, N, tx, tx * 0.12)
    const points = online ? ts.map((t0, i) => ({ t: t0, cpu: cpu[i], mem: mem[i], conns: c[i], users: Math.round((c[i] ?? 0) * 0.8), tx: t[i], rx: Math.round((t[i] ?? 0) * 0.2), up: t[i], down: Math.round((t[i] ?? 0) * 0.2), rps: Math.round((c[i] ?? 0) / 3), disk: 48, drops: i % 9 === 0 ? 3 : 0 })) : []
    return {
      kind,
      id,
      name,
      online,
      status: online ? 'online' : 'offline',
      uptime_s: online ? 21 * 86400 : null,
      link,
      metrics: kind === 'control' ? ['cpu', 'mem', 'rps', 'disk'] : ['conns', 'tx', 'rx', 'cpu', 'mem', 'disk', 'drops'],
      now: points.at(-1) ?? null,
      points,
    }
  }
  return {
    generated_at: iso(0),
    machines: [
      machine('control', 'control', 'panel.example.com', true, 3, null, 30, 2),
      ...nodes.map((n) => machine(n.role, `node-${n.id}`, n.name ?? n.hostname, n.status === 'online', 10 + n.id * 5, `/nodes/${n.id}`, n.live?.clients ?? 0, n.live?.tx_mbps ?? 0)),
    ],
  }
}

export function clusterStats(range: string): ClusterStats {
  const [n, step] = range === '7d' ? [168, 3600] : range === '24h' ? [96, 900] : [60, 60]
  const cpu = wave(5, n, 34, 16)
  const mem = wave(6, n, 52, 8)
  return {
    range: range === '7d' || range === '24h' ? range : '1h',
    step_s: step,
    points: Array.from({ length: n }, (_, i) => ({ t: iso(-(n - 1 - i) * step * 1000), cpu: cpu[i] ?? 0, mem: mem[i] ?? 0 })),
  }
}

const check = (id: ServiceHealth['checks'][number]['id'], group: ServiceHealth['checks'][number]['group'], pass: boolean, reason: string, severity: 'critical' | 'warning' | 'info' = 'warning', params?: Record<string, string>) => ({
  id,
  group,
  pass,
  severity,
  reason,
  params,
  fix_link: pass ? null : '/settings',
})

export const health: ServiceHealth = {
  generated_at: iso(0),
  state: 'attention',
  checks: [
    check('admin_2fa', 'security', true, 'admin_2fa.ok', 'critical'),
    check('https', 'security', true, 'https.ok', 'critical'),
    check('api_keys_scoped', 'security', true, 'api_keys_scoped.ok'),
    check('license', 'security', true, 'license.ok', 'critical'),
    check('backups', 'data', true, 'backups.ok', 'critical'),
    check('db_tls', 'data', true, 'db_tls.local', 'info'),
    check('redis_auth', 'data', true, 'redis_auth.ok'),
    check('clock_sync', 'infra', true, 'clock_sync.ok'),
    check('disk_free', 'infra', true, 'disk_free.ok'),
    check('ffmpeg', 'infra', true, 'ffmpeg.ok'),
    check('nodes_offline', 'infra', false, 'nodes_offline.fail', 'warning', { names: 'node-south-01', count: '1' }),
  ],
}

const HOST = 'provider.example.com'
const shaky = (stream_id: number, name: string, falls: number, down_s: number, reason: string, host: string, since: number | null, last: number, sources: number, viewers: number, cause: UnstableChannel['cause']): UnstableChannel => ({
  stream_id, name, falls, down_s, reason, host, since: since === null ? null : iso(-since * MIN), last_fall_at: iso(-last * MIN), sources, viewers, cause,
})
const outageAt = iso(-100 * MIN)
export const stability = (hours = 6): ChannelStability => ({
  generated_at: iso(0),
  window_hours: hours,
  min_falls: hours === 6 ? 3 : hours === 24 ? 6 : 20,
  channels: 214,
  counts: { dead: 3, unstable: 2, outages: 1 },
  dead: [
    shaky(412, 'Music Hits', 1, 21600, 'forbidden', 'backup.example.net', null, 150, 1, 6, 'access'),
    shaky(413, 'Regional News', 1, 9000, 'not_found', HOST, 150, 150, 1, 0, 'removed'),
    shaky(414, 'Documentary HD', 1, 7200, 'unavailable', HOST, 120, 120, 2, 14, 'unreachable'),
  ],
  unstable: [
    shaky(118, 'Movies Prime', 9, 1260, 'no_data', HOST, null, 12, 2, 31, 'no_signal'),
    shaky(305, 'Kids Fun', 4, 190, 'ended', 'backup.example.net', null, 55, 1, 9, 'closed'),
  ],
  outages: [{ at: outageAt, until: iso(-97 * MIN), channels: 4, still_down: 1, host: HOST, host_channels: 3 }],
  hosts: [
    { key: HOST, channels: 160, dead: 2, unstable: 1, reason: 'no_data' },
    { key: 'backup.example.net', channels: 12, dead: 1, unstable: 1, reason: 'forbidden' },
  ],
  reasons: ['ended', 'forbidden', 'no_data', 'not_found', 'unavailable'].map((key, i) => ({ key, channels: 0, dead: i % 2 || i === 4 ? 1 : 0, unstable: i % 2 || i === 4 ? 0 : 1, reason: '' })),
  series: Array.from({ length: 24 }, (_, i) => ({ at: iso((i - 24) * hours * 2.5 * MIN), own: (i * 7) % 4, together: i === 17 ? 4 : 0 })),
})
export const outage = (): ChannelOutage => ({
  ...stability().outages[0]!,
  rows: [[414, 'Documentary HD', true], [118, 'Movies Prime', false], [119, 'Sports One', false], [120, 'Cartoons', false]].map(([stream_id, name, off], i) => ({
    stream_id: stream_id as number, name: name as string, host: i === 3 ? 'backup.example.net' : HOST, reason: 'unavailable', down_s: off ? 7200 : 140, off: off as boolean,
  })),
})
export function diagnosis(id: number): ChannelDiagnosis {
  const s = stability()
  const c = [...s.dead, ...s.unstable].find((x) => x.stream_id === id) ?? s.unstable[0]!
  const dead = s.dead.includes(c)
  return {
    ...c,
    window_hours: 6,
    group: dead ? 'dead' : 'unstable',
    state: dead ? 'error' : 'running',
    falls_total: c.falls + 1,
    history: Array.from({ length: c.falls }, (_, i) => ({ start: iso(-(12 + i * 35 + (dead ? 138 : 0)) * MIN), end: iso(-(dead ? 0 : 9 + i * 35) * MIN), reason: c.reason, together: i === 2, ongoing: dead })),
    source_states: Array.from({ length: c.sources }, (_, i) => ({
      id: id * 10 + i, position: i + 1, host: i ? 'backup.example.net' : c.host, errors: i ? 0 : 84, code: i ? '' : c.reason,
      message: i ? '' : 'ffmpeg exited (exit status 8): Error opening input files: Server returned 403 Forbidden (access denied)', last_error_at: i ? null : iso(-MIN),
    })),
    provider: s.hosts.find((h) => h.key === c.host)!,
    played: c.viewers,
    failed: dead ? c.viewers : 2,
  }
}

const LG = 'LG TV (Chrome 132)'
const stuck = (line_id: number, username: string, reopens: number, watched_s: number, device: string, output: string, channel: string, isp: string, cause: StuckClient['cause']): StuckClient => ({
  line_id, username, reopens, sessions: reopens + 6, watched_s, longest_s: Math.min(watched_s, cause === 'server_cut' ? 14 : 1900), device, output, stream_id: 118, channel, channels: 3, isp,
  first_byte_ms: 340, last_at: iso(-6 * MIN), cause, cause_reopens: Math.round(reopens * 0.8),
})
export const clientHealth = (hours = 6): ClientHealth => ({
  generated_at: iso(0),
  window_hours: hours,
  min_reopens: hours === 6 ? 10 : hours === 24 ? 20 : 40,
  min_per_hour: 4,
  watching: 64,
  counts: { clients: 4, resale: 1 },
  clients: [
    stuck(1001, 'maria82', 188, 435, LG, 'ts', 'Movies Prime', 'Example Fiber', 'server_cut'),
    stuck(1002, 'joao.silva', 141, 9000, 'MaxPlayer 1.1.149', 'ts', 'Sports One', 'Example Mobile', 'overlap'),
    stuck(1003, 'casa.lima', 31, 5200, 'TiviMate 5.1.0', 'ts', 'Kids Fun', 'Example Fiber', 'source_pause'),
    stuck(1004, 'pedro_tv', 14, 7400, 'LG TV (Chrome 53)', 'hls', 'News 24', 'Example Rural', 'unknown'),
  ],
  resale: [stuck(1005, 'resale-north', 410, 130000, 'Lavf 58.22.100', 'ts', 'Sports One', 'Example Hosting', 'unknown')],
  devices: [
    { device: LG, output: 'ts', clients: 8, held: 0, sessions: 378, stuck: 1 },
    { device: 'MaxPlayer 1.1.149', output: 'ts', clients: 9, held: 7, sessions: 190, stuck: 1 },
    { device: 'TiviMate 5.1.0', output: 'ts', clients: 22, held: 21, sessions: 240, stuck: 1 },
    { device: 'LG TV (Chrome 53)', output: 'hls', clients: 4, held: 3, sessions: 32, stuck: 1 },
    { device: LG, output: 'hls', clients: 7, held: 6, sessions: 80, stuck: 0 },
  ],
  isps: [
    { key: 'Example Fiber', id: 0, clients: 30, stuck: 2 },
    { key: 'Example Mobile', id: 0, clients: 12, stuck: 1 },
    { key: 'Example Rural', id: 0, clients: 3, stuck: 1 },
  ],
  channels: [
    { key: 'Kids Fun', id: 305, clients: 3, stuck: 2 },
    { key: 'Movies Prime', id: 118, clients: 14, stuck: 1 },
    { key: 'Sports One', id: 119, clients: 21, stuck: 1 },
  ],
  series: Array.from({ length: 24 }, (_, i) => ({ at: iso((i - 24) * hours * 2.5 * MIN), reopens: (i * 13) % 37 })),
})
export function clientDiagnosis(id: number): ClientDiagnosis {
  const h = clientHealth()
  const c = [...h.clients, ...h.resale].find((x) => x.line_id === id) ?? h.clients[0]!
  const cut = c.cause === 'server_cut'
  return {
    ...c,
    window_hours: 6,
    group: h.resale.some((x) => x.line_id === id) ? 'resale' : 'clients',
    formats: [{ device: c.device, output: c.output, sessions: c.sessions, reopens: c.reopens, held: cut ? 0 : 5, longest_s: c.longest_s }],
    by_channel: [
      { stream_id: 118, name: c.channel, sessions: c.sessions - 2, reopens: c.reopens, watched_s: c.watched_s - 40, failing: c.cause === 'source_pause' },
      { stream_id: 120, name: 'Cartoons', sessions: 2, reopens: 0, watched_s: 40, failing: false },
    ],
    now: cut ? [] : [{ started_at: iso(-33 * MIN), seconds: 1980, stream_id: 118, channel: c.channel, device: c.device, output: c.output }],
    whys: { [c.cause]: c.cause_reopens, channel_error: c.reopens - c.cause_reopens },
    history: Array.from({ length: 40 }, (_, i) => {
      const why = i % 5 === 4 ? 'channel_error' : (c.cause as 'overlap')
      const at = -(40 + i * 3) * MIN
      const seconds = cut ? 2.1 : 40 + ((i * 37) % 90)
      return {
        started_at: iso(at), ended_at: iso(at + seconds * 1000), seconds, back_s: why === 'overlap' ? -2.3 : 6.1, why, stream_id: 118, channel: c.channel, device: c.device, output: c.output, isp: c.isp,
        bytes_out: Math.round(seconds * 340_000), end_reason: 'closed', first_byte_ms: 340, others: 0, error_code: why === 'channel_error' ? 'http_404' : null,
        play: cut || c.output === 'hls' ? null : { start_ms: 9800, wait_ms: why === ('source_pause' as string) ? 11_400 : 3100, stall_ms: 120, skips: 0 },
      }
    }),
    ends: { closed: c.sessions - 3, idle: 3 },
  }
}

// Panel users: one admin and a few resellers.
const user = (id: number, username: string, role: PanelUser['role'], credits: number, group_id: number, parent_id: number | null = null): PanelUser => ({
  id,
  username,
  password: '',
  email: `${username}@example.com`,
  role,
  credits,
  group_id,
  parent_id,
  enabled: true,
  panel_login: true,
  totp_enabled: role === 'admin',
  line_count: 0,
  locale: 'en',
  last_login_at: iso(-(id * 5) * HOUR),
  last_login_ip: `198.51.100.${10 + id}`,
  created_at: iso(-(200 - id * 10) * DAY),
  updated_at: iso(-id * DAY),
})

export const users: PanelUser[] = [
  user(1, 'admin', 'admin', 0, 1),
  user(7, 'support', 'admin', 0, 3),
  user(2, 'juliana', 'reseller', 42, 2),
  user(3, 'marcos', 'reseller', 118, 2),
  user(4, 'paula', 'reseller', 7, 2),
  user(5, 'ricardo', 'reseller', 260, 2),
  user(6, 'sofia', 'reseller', 15, 2, 3),
]

const brief = (u: PanelUser): UserBrief => ({ id: u.id, username: u.username, role: u.role })

export const groups: UserGroup[] = [
  { id: 1, name: 'Administrators', role: 'admin', require_2fa: true, member_count: 1, builtin: 'administrator', permissions: [], created_at: iso(-200 * DAY), updated_at: iso(-200 * DAY) },
  { id: 2, name: 'Resellers', role: 'reseller', require_2fa: false, member_count: 5, permissions: ['lines:read', 'lines:write'], created_at: iso(-200 * DAY), updated_at: iso(-30 * DAY) },
  { id: 3, name: 'Support', role: 'admin', require_2fa: true, member_count: 1, builtin: 'support', permissions: ['tickets:read', 'lines:read'], created_at: iso(-150 * DAY), updated_at: iso(-20 * DAY) },
]

export const packages: Package[] = [
  ['Basic 1 Month', 1, '1m', 1, [601]],
  ['Premium 1 Month', 2, '1m', 2, [601]],
  ['Premium 3 Months', 2, '3m', 5, [601]],
  ['Sports Only', 1, '1m', 1, [602]],
  ['Family 6 Months', 3, '6m', 9, [603, 604]],
].map(([name, max, dur, credits, bouquet_ids], i) => ({
  id: 701 + i,
  name: name as string,
  allow_trial: i < 2,
  trial_duration: '24h',
  trial_credits: 0,
  allow_official: true,
  official_duration: dur as string,
  official_credits: credits as number,
  max_connections: max as number,
  allowed_outputs: ['ts', 'm3u8'],
  is_restreamer: false,
  bouquet_ids: bouquet_ids as number[],
  line_count: 0,
  created_at: iso(-100 * DAY),
  updated_at: iso(-10 * DAY),
}))

// Lines: about 60, mostly active.
const FIRST = ['ana', 'bruno', 'carla', 'diego', 'elisa', 'felipe', 'gabi', 'hugo', 'iris', 'joao', 'karen', 'leo', 'marta', 'nico', 'olga', 'pedro', 'quinn', 'rosa', 'sam', 'tina']
const resellers = users.filter((u) => u.role === 'reseller')

export const lines: Line[] = Array.from({ length: 60 }, (_, i) => {
  const kind = i % 10 === 3 ? 'expired' : i % 15 === 7 ? 'disabled' : i % 20 === 11 ? 'banned' : 'active'
  const trial = kind === 'active' && i % 9 === 4
  const owner = i % 6 === 0 ? (users[0] as PanelUser) : (resellers[i % resellers.length] as PanelUser)
  const pkg = packages[i % packages.length] as Package
  const expMs = kind === 'expired' ? -(1 + (i % 20)) * DAY : trial ? 18 * HOUR : (i % 8 === 2 ? 2 + (i % 5) : 10 + ((i * 7) % 170)) * DAY
  const username = `${FIRST[i % FIRST.length]}${100 + i * 7}`
  return {
    id: 1001 + i,
    username,
    password: `pw${(i * 7919) % 100000}`,
    client_name: `${username.replace(/\d+/, '')} ${String.fromCharCode(65 + (i % 26))}.`.replace(/^\w/, (c) => c.toUpperCase()),
    status: kind,
    banned: kind === 'banned',
    enabled: kind !== 'disabled',
    is_trial: trial,
    owner: brief(owner),
    owner_id: owner.id,
    package_id: pkg.id,
    bouquet_ids: pkg.bouquet_ids,
    max_connections: pkg.max_connections ?? 1,
    connection_policy: 'kick_oldest',
    ...(i === 2 && { connections_line_id: 1002, connections_line: { id: 1002, username: `${FIRST[1]}107` } }),
    is_restreamer: i === 17,
    live_format: i === 1 ? 'auto' : 'default',
    ...(i === 1 && {
      live_players: [
        { user_agent: 'com.example.player/115 (Linux; Android 12; Smart TV Pro)', state: 'hls', since: iso(-2 * HOUR) },
        { user_agent: 'ExamplePlayer/1.1 (Linux; Android 9; TV Box)', state: 'ts', since: iso(-1 * DAY) },
      ],
    }),
    exp_date: iso(expMs),
    active_connections: 0,
    last_ip: kind === 'active' ? `203.0.113.${20 + (i % 200)}` : null,
    last_activity_at: kind === 'active' ? iso(-(i % 30) * HOUR) : iso(-(10 + i) * DAY),
    created_at: iso(-(30 + i * 3) * DAY),
    updated_at: iso(-(i % 7) * DAY),
  }
})

// Live connections: 30 sessions on active lines.
const COUNTRIES = ['BR', 'BR', 'BR', 'US', 'PT', 'ES', 'MX', 'AR', 'CL', 'CO']
const ISPS = ['Example Fiber', 'Sample Telecom', 'Demo Broadband', 'Test Net Mobile', 'Acme Cable']
const UAS = ['VLC/3.0.20 LibVLC/3.0.20', 'Kodi/21.0 (Linux; Android 12)', 'ExoPlayerLib/2.19.1', 'Lavf/60.16.100', 'Mozilla/5.0 (SMART-TV; Linux) AppleWebKit/537.36']
const activeLines = lines.filter((l) => l.status === 'active')
const running = streams.filter((s) => s.health.state === 'running')
const ip = (i: number) => (i % 2 ? `198.51.100.${30 + (i % 200)}` : `203.0.113.${40 + (i % 200)}`)

function content(i: number, cr: () => number) {
  if (i % 8 === 5) {
    const m = pick(cr, movies)
    return { content_kind: 'movie' as const, content_id: m.id, content_name: m.name }
  }
  if (i % 11 === 6) {
    const s = pick(cr, series)
    const e = episodesOf(s.id)[0]
    return { content_kind: 'episode' as const, content_id: e?.id ?? 0, content_name: `${s.name} S01E01` }
  }
  const s = pick(cr, running)
  return { content_kind: 'live' as const, content_id: s.id, content_name: s.name }
}

const cr = rng(99)
export const connections: Connection[] = Array.from({ length: 30 }, (_, i) => {
  const l = activeLines[(i * 3) % activeLines.length] as Line
  const node = nodes[i % 2] as Node
  return {
    session_id: `demo-${(0x1a2b3c + i * 7741).toString(16)}`,
    state: i === 13 ? 'pending' : 'active',
    line: { id: l.id, username: l.username ?? '', owner_id: l.owner_id, resale: (l.max_connections ?? 0) >= 10 },
    ...content(i, cr),
    node_id: node.id,
    node_name: node.name,
    proxy_id: i % 4 === 0 ? 3 : null,
    proxy_name: i % 4 === 0 ? 'proxy-west-01' : null,
    output: pick(cr, ['ts', 'ts', 'hls'] as const),
    ip: ip(i),
    country_code: pick(cr, COUNTRIES),
    asn: 64500 + (i % 12),
    isp: pick(cr, ISPS),
    user_agent: pick(cr, UAS),
    host: i % 3 === 0 ? 'tv.example.net' : 's1.example.com',
    started_at: iso(-Math.round(2 + cr() * (i % 9 === 4 ? 1100 : 300)) * MIN),
    bytes_out: Math.round((50 + cr() * 2000) * 1024 * 1024),
    bitrate_kbps: Math.round(2500 + cr() * 5500),
    control_ms: Math.round(8 + cr() * 30),
    node_first_byte_ms: Math.round(60 + cr() * 300),
  }
})

for (const c of connections) {
  const l = lines.find((x) => x.id === c.line.id)
  if (l) Object.assign(l, { active_connections: l.active_connections + 1, last_activity_at: c.started_at })
}
for (const u of users) Object.assign(u, { line_count: lines.filter((l) => l.owner_id === u.id).length })
for (const p of packages) Object.assign(p, { line_count: lines.filter((l) => l.package_id === p.id).length })

const hr = rng(123)
export const history: HistorySession[] = Array.from({ length: 150 }, (_, i) => {
  const l = activeLines[(i * 7) % activeLines.length] as Line
  const ended = -Math.round(10 + i * 37 + hr() * 30) * MIN
  const dur = Math.round(120 + hr() * 7200)
  return {
    session_id: `hist-${(0x9f0000 + i * 313).toString(16)}`,
    line: { id: l.id, username: l.username ?? '', owner_id: l.owner_id },
    ...content(i, hr),
    node_id: (i % 2) + 1,
    ip: ip(i + 7),
    country_code: pick(hr, COUNTRIES),
    asn: 64500 + (i % 12),
    isp: pick(hr, ISPS),
    user_agent: pick(hr, UAS),
    output: i % 3 ? 'ts' : 'hls',
    started_at: iso(ended - dur * 1000),
    ended_at: iso(ended),
    duration_s: dur,
    bytes_out: Math.round(dur * (300 + hr() * 600) * 1024),
    end_reason: pick(hr, ['client_closed', 'client_closed', 'client_closed', 'kicked', 'idle_timeout']),
  }
})

export function statsSummary(): StatsSummary {
  const online = nodes.filter((n) => n.status === 'online')
  return {
    generated_at: iso(0),
    connections: connections.length,
    online_lines: new Set(connections.map((c) => c.line.id)).size,
    lines_active: activeLines.length,
    streams_online: streams.filter((s) => s.health.state === 'running' || s.health.state === 'fallback').length,
    streams_offline: streams.filter((s) => s.health.state === 'error' || s.health.state === 'stopped').length,
    created_online: 4,
    created_offline: 0,
    bandwidth: {
      rx_mbps: online.reduce((a, n) => a + (n.live?.rx_mbps ?? 0), 0),
      tx_mbps: online.reduce((a, n) => a + (n.live?.tx_mbps ?? 0), 0),
      nodes: nodes.map((n) => ({ id: n.id, name: n.name ?? n.hostname, status: n.status, rx_mbps: n.live?.rx_mbps ?? 0, tx_mbps: n.live?.tx_mbps ?? 0 })),
    },
  }
}

// Tickets from resellers.
const TICKETS: [number, string, Ticket['priority'], Ticket['status'], string[]][] = [
  [2, 'Channel Sports Arena 2 is buffering', 'high', 'open', ['Some clients say Sports Arena 2 stops every few minutes tonight.']],
  [3, 'Need more credits for this month', 'normal', 'answered', ['Can you add 100 credits to my account?', 'Done. 100 credits added.']],
  [4, 'How do I renew a trial line?', 'low', 'closed', ['A trial ended. How do I turn it into a paid line?', 'Open the line and press Renew. Pick the package.', 'Thanks, it worked.']],
  [5, 'Client cannot log in on smart TV', 'normal', 'open', ['The app shows a login error with the right password.']],
  [6, 'Request: new kids channels', 'low', 'answered', ['Could we get more channels for kids?', 'We added Toon Planet and Junior Learning.']],
  [2, 'Wrong expiry date on a line', 'normal', 'open', ['Line ana100 shows one month less than it should.']],
]

export const tickets: Ticket[] = TICKETS.map(([uid, subject, priority, status, msgs], i) => {
  const u = users.find((x) => x.id === uid) as PanelUser
  const admin = users[0] as PanelUser
  const start = -(i * 2 + 1) * DAY
  return {
    id: 801 + i,
    user: brief(u),
    subject,
    priority,
    status,
    body: msgs[0] ?? '',
    unread: status === 'open' ? 1 : 0,
    messages: msgs.map((body, n) => ({
      id: 8000 + i * 10 + n,
      author: brief(n % 2 ? admin : u),
      body,
      created_at: iso(start + n * 3 * HOUR),
      read_at: n === msgs.length - 1 && status === 'open' ? null : iso(start + n * 3 * HOUR + HOUR),
    })),
    created_at: iso(start),
    updated_at: iso(start + (msgs.length - 1) * 3 * HOUR),
  }
})

export const settings: Settings = {
  general: {
    server_name: 'Bitstream Demo',
    panel_url: 'https://panel.example.com',
    client_url: 'http://tv.example.com',
    timezone: 'America/Sao_Paulo',
    default_locale: 'en',
    phone_country_code: '55',
    cache_images: true,
    message_of_day: 'Welcome to the demo panel.',
    maintenance_mode: false,
    maintenance_message: '',
  },
  streaming: {
    default_mode: 'ffmpeg',
    default_on_demand: false,
    default_idle_timeout_s: 60,
    ts_buffer_seconds: 6,
    client_prebuffer_seconds: 10,
    restreamer_prebuffer_seconds: 1,
    on_demand_start_wait_seconds: 15,
    slow_client_queue_mb: 16,
    slow_client_stall_seconds: 60,
    default_probe_size: 0,
    default_analyze_duration_ms: 0,
    hls_segment_seconds: 4,
    hls_window_segments: 6,
    max_stream_buffer_mb: 64,
    max_concurrent_starts_per_node: 10,
    source_failover_seconds: 10,
    primary_return_healthy_seconds: 120,
    warm_backup_delay_seconds: 8,
    warm_backup_min_pause_ms: 2000,
    scheduled_restarts_at_once: 2,
    default_user_agent: 'Bitstream/1.0',
    default_headers: '',
    balance_by: 'connections',
    vod_speed_limit: false,
    vod_max_mbps: 10,
    vod_burst_mb: 30,
    restreamer_bypass_proxy: false,
    auto_hls: false,
    keepalive: false,
  },
  client_api: {
    ip_check: 'prefix',
    trusted_proxies: [],
    allow_hls: true,
    allow_ts: true,
    legacy_urls: true,
    playlist_enabled: true,
    show_category_duplicates: false,
    vod_sort_newest: true,
    expired_video_url: '',
    max_failed_logins_per_ip: 20,
  },
  security: {
    panel_allowed_ips: [],
    panel_domain_only: false,
    login_max_attempts: 5,
    login_lockout_minutes: 15,
    session_days: 14,
    require_2fa_admins: true,
    login_attempts_retention_days: 30,
    auto_block_bruteforce: true,
  },
  epg: { enabled: true, days_ahead: 7, days_back: 1, auto_map_new_streams: true },
  history: { retention_months: 6, aggregate_retention_months: 24 },
  backups: { schedule: 'daily', keep: 7, include_history: false },
  monitoring: { metrics_enabled: false, metrics_allowed_ips: [], metrics_token_set: false },
}

/** FFmpeg and Python of a server. */
export const programs: NodePrograms = {
  supported: true,
  ffmpeg: [
    { version: '8.1', full: '8.1', default: true, channels: 0 },
    { version: '7.1', full: '7.1.1', default: false, channels: 3 },
  ],
  python: ['3.11', '3.12', '3.13', '3.14'].map((version) => ({ version, state: version === '3.12' ? 'ready' : 'missing', chosen: version === '3.12', plugins: [] })),
}

export const youtube: YouTube = {
  enabled: true,
  auto_update: true,
  max_height: 1080,
  cookies: false,
  cookies_at: null,
  proxy_host: '',
  servers: [1, 2, 3].map((id) => ({
    id,
    name: `Edge ${id}`,
    online: true,
    cookies: id === 2,
    state: id === 3 ? 'too_old' : 'ready',
    yt_dlp: id === 3 ? '' : '2026.12.30',
    deno: id === 3 ? '' : '2.9.10',
    checked_at: id === 3 ? null : new Date(Date.now() - 3 * 3_600_000).toISOString(),
    error: '',
  })),
}

/** Plugin store: one free plugin and one paid, near its end date. */
export const store = (): Store => {
  const at = new Date(Date.now() - 20 * 86_400_000).toISOString()
  const base = { icon: null, photos: [], bitstream: '*', request: null, compatible: true }
  return {
    state: 'ok',
    currency: 'USD',
    plugins: [
      { ...base, id: 'hello', category: 'tools', version: '1.0.0', price_type: 'free', price_cents: 0, permissions: ['streams:read'], installed_version: null, update: false,
        texts: { en: { name: 'Hello', short: 'Example plugin with every feature a plugin can use.', description: 'Adds a prefix to channel names and a message at sign in.' } },
        versions: [{ version: '1.0.0', notes: { en: 'First version.' }, at, bytes: 3_100_000 }], grant: { ok: false, reason: 'no_grant', paid: false, ends_at: null } },
      { ...base, id: 'sync', category: 'content', version: '1.2.0', price_type: 'once', price_cents: 5000, permissions: ['catalog:sync', 'catalog:read'], installed_version: '1.1.0', update: true,
        texts: { en: { name: 'Synchronizer', short: 'Keeps channels, movies and series equal to a source panel.', description: 'Reads another panel you own and copies what changed.\nRuns on a schedule.' } },
        versions: [{ version: '1.2.0', notes: { en: 'Faster first run.' }, at, bytes: 5_200_000 }], grant: { ok: true, reason: '', paid: true, ends_at: new Date(Date.now() + 5 * 86_400_000).toISOString() } },
    ],
  }
}

/** GET /lines/{id}/usage: a client who watches most days. */
export function lineUsage() {
  const gb = 1e9
  const days = Array.from({ length: 30 }, (_, i) => {
    const on = i % 6 !== 2
    return { day: new Date(Date.now() - (29 - i) * 86_400_000).toISOString().slice(0, 10), online_seconds: on ? 5400 + ((i * 1700) % 9000) : 0, live_bytes: on ? (6 + ((i * 3) % 9)) * gb : 0, vod_bytes: on ? (2 + ((i * 5) % 7)) * gb : 0 }
  })
  const split = (live: number, vod: number, s: number) => {
    const t = (bytes: number, k: number) => ({ bytes, seconds: Math.round(s * k), sessions: Math.round(400 * k) })
    return { total: t(live + vod, 1), live: t(live, 0.7), vod: t(vod, 0.3) }
  }
  const sum = (k: 'live_bytes' | 'vod_bytes' | 'online_seconds') => days.reduce((n, d) => n + d[k], 0)
  return {
    since: '2026-03-04', all_time: split(2.31e12, 0.84e12, 4_100_000), last_30_days: split(sum('live_bytes'), sum('vod_bytes'), sum('online_seconds') * 1.2), days,
    top: [
      { kind: 'live', id: 101, name: 'Mountain TV', seconds: 96_000, bytes: 88 * gb },
      { kind: 'series', id: 7, name: 'Harbor Lights', seconds: 41_000, bytes: 37 * gb },
      { kind: 'movie', id: 12, name: 'Open Road', seconds: 7_100, bytes: 6 * gb },
    ],
    ips: 3, apps: 2, last_watched_at: new Date(Date.now() - 5 * 3_600_000).toISOString(),
    engagement: { score: 87, level: 'high', active_days: 25, window_days: 30, daily_seconds: Math.round(sum('online_seconds') / 25), online_seconds: sum('online_seconds') },
    renewal: { chance: 89, level: 'high', reason: '', renewals: 2, factors: [{ code: 'base', points: 20 }, { code: 'frequency', points: 29 }, { code: 'recent', points: 15 }, { code: 'steady', points: 5 }, { code: 'renewed', points: 20 }] },
  }
}
