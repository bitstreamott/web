/**
 * Operations and business endpoints: dashboard, lines, users, packages, connections,
 * nodes, security, tickets, backups, settings and the signed-in account.
 * Every shape comes from the spec through ./types.
 */
import { api, type ListParams } from './client'
import type { paths } from './schema'
import type {
  NodePrograms,
  ChannelDiagnosis,
  ChannelOutage,
  ChannelStability,
  LineUsage,
  ClientDiagnosis,
  ClientHealth,
  ClusterStats,
  TailscaleStatus,
  MachineList,
  ServiceHealth,
  AiExplainRequest,
  AiExplanation,
  AiSettings,
  ApiKey,
  ApiKeyCreate,
  ApiKeyCreated,
  ApiKeyUpdate,
  LegacyApi,
  AuditEntry,
  Backup,
  DatabaseAccessCreate,
  DatabaseAccessCreated,
  DatabaseSecurity,
  HostService,
  PanelUpdate,
  Reauth,
  BlockedAsn,
  BlockedCountry,
  BlockedIp,
  BlockedIpCreate,
  BlockedUserAgent,
  BlockedUserAgentCreate,
  BulkResult,
  CacheStats,
  CacheTarget,
  Certificate,
  CloudflareChange,
  CloudflareDomain,
  CloudflareStatus,
  CloudflareZone,
  Connection,
  CreditAdjust,
  CreditBalance,
  CreditEntry,
  Dashboard,
  GeoData,
  GeoIPLookup,
  GeoIPStatus,
  HistorySession,
  JoinToken,
  JoinTokenCreate,
  NodeSetup,
  SSHCheckRequest,
  SSHCheckResult,
  SSHHostKey,
  SSHInstallJob,
  SSHInstallRequest,
  LicenseStatus,
  Line,
  LineBulkAction,
  LineCreate,
  LineRenew,
  LineRenewResult,
  LineUpdate,
  LoginAttempt,
  Node,
  NodeDomains,
  NodeStats,
  NodeStreamRow,
  NodeSystemTuning,
  NodeCapacity,
  NodeUpdate,
  Package,
  PackageCreate,
  PageMeta,
  PanelUser,
  PasswordChange,
  Permission,
  PlaylistLinks,
  Process,
  ProcessMachine,
  RecoveryCodes,
  SearchResults,
  Session,
  Settings,
  SettingsGroup,
  StatsSummary,
  SystemVersion,
  Ticket,
  TicketCreate,
  TicketMessage,
  TicketUpdate,
  TotpEnrollment,
  TuningSuggestion,
  UserCreate,
  UserGroup,
  UserGroupCreate,
  RoleCreate,
  RoleUpdate,
  UserUpdate,
} from './types'

/** List envelope from the spec: {"data": [...], "meta": {...}}. */
/** Free keys come only from our site, never from the panel itself. */
export const GET_LICENSE_URL = 'https://bitstreamott.com/get-license'
export const LICENSE_KEY = /^BSL(-[A-Z2-7]{5}){4}$/

export interface List<T> {
  data: T[]
  meta: PageMeta
}

const list =
  <T>(path: string) =>
  (query: ListParams = {}) =>
    api<List<T>>(path, { query })
const patch = <T>(path: string, body: unknown) => api<T>(path, { method: 'PATCH', body })
const del = (path: string) => api<void>(path, { method: 'DELETE' })

export const dashboardApi = {
  summary: () => api<Dashboard>('/dashboard'),
  geo: () => api<GeoData>('/stats/geo'),
  /** Admin only: service status checks (cached 60 s server side). */
  health: () => api<ServiceHealth>('/dashboard/health'),
  /** Admin only: dead and unstable channels and outages of the last hours (cached 60 s). */
  stability: (hours = 6) => api<ChannelStability>('/dashboard/stability', { query: { hours } }),
  /** Admin only: one outage with its channels. at is the one in the list above. */
  outage: (at: string, hours: number) => api<ChannelOutage>('/dashboard/stability/outage', { query: { at, hours } }),
  /** Admin only: falls, sources, provider and clients of one channel. */
  diagnosis: (id: number, hours: number) => api<ChannelDiagnosis>(`/dashboard/stability/${id}`, { query: { hours } }),
  /** Admin only: clients that keep reopening live channels (cached 60 s). */
  clientHealth: (hours = 6) => api<ClientHealth>('/dashboard/client-health', { query: { hours } }),
  /** Admin only: the live sessions of one line. */
  clientDiagnosis: (id: number, hours: number) => api<ClientDiagnosis>(`/dashboard/client-health/${id}`, { query: { hours } }),
  /** Admin only: every machine with its last hour, one call (cached 5 s). */
  machines: () => api<MachineList>('/dashboard/machines'),
  /** Admin only: cluster CPU and memory. */
  cluster: (range: '1h' | '24h' | '7d') => api<ClusterStats>('/stats/cluster', { query: { range } }),
  /** Live strip on top of every page (cached 5 s server side). */
  strip: () => api<StatsSummary>('/stats/summary'),
  /** Ctrl+K remote groups: lines, resellers, streams, movies, series (5 each). */
  search: (q: string, signal?: AbortSignal) => api<SearchResults>('/search', { query: { q }, signal }),
  /** Daily buckets, used for the 7 and 30 day dashboard views. */
  usage: (from: string) =>
    api<{
      series: {
        key: string
        points: { day: string; bytes_out?: number; watch_seconds?: number; sessions?: number }[]
      }[]
    }>('/stats/bandwidth', {
      query: { from },
    }),
}

export type BandwidthSeries = {
  key: string
  points: { day: string; bytes_out?: number; watch_seconds?: number; sessions?: number }[]
}[]

export const statsApi = {
  history: list<HistorySession>('/history/connections'),
  /** Daily buckets. group_by splits the series by node or content kind. */
  bandwidth: (query: { from: string; group_by?: 'none' | 'node' | 'content_kind'; node_id?: number }) =>
    api<{ series: BandwidthSeries }>('/stats/bandwidth', { query }).then((r) => r.series),
  top: (query: {
    from: string
    subject: 'content' | 'lines' | 'countries' | 'user_agents'
    kind?: 'live' | 'movie' | 'series'
    metric?: 'watch_seconds' | 'bytes_out' | 'sessions'
    limit?: number
  }) => api<{ data: { key?: string; label?: string; value?: number }[] }>('/stats/top', { query }).then((r) => r.data),
}

export const linesApi = {
  list: list<Line>('/lines'),
  get: (id: number) => api<Line>(`/lines/${id}`),
  create: (body: LineCreate) => api<Line>('/lines', { body }),
  update: (id: number, body: Partial<LineUpdate>) => patch<Line>(`/lines/${id}`, body),
  remove: (id: number) => del(`/lines/${id}`),
  renew: (id: number, body: LineRenew) => api<LineRenewResult>(`/lines/${id}/renew`, { body }),
  setState: (id: number, action: 'enable' | 'disable' | 'ban' | 'unban') =>
    api<Line>(`/lines/${id}/${action}`, { method: 'POST' }),
  kill: (id: number) => api<{ killed: number }>(`/lines/${id}/kill`, { method: 'POST' }),
  usage: (id: number) => api<LineUsage>(`/lines/${id}/usage`),
  links: (id: number, https?: boolean) => api<PlaylistLinks>(`/lines/${id}/playlist-links`, { query: { https } }),
  connections: (id: number) => api<{ data: Connection[] }>(`/lines/${id}/connections`).then((r) => r.data),
  bulk: (ids: number[], action: LineBulkAction, params?: Record<string, unknown>) =>
    api<BulkResult>('/lines/bulk', { body: { ids, action, params } }),
}

export const usersApi = {
  list: list<PanelUser>('/users'),
  get: (id: number) => api<PanelUser>(`/users/${id}`),
  create: (body: UserCreate) => api<PanelUser>('/users', { body }),
  update: (id: number, body: Partial<UserUpdate>) => patch<PanelUser>(`/users/${id}`, body),
  remove: (id: number) => del(`/users/${id}`),
  adjustCredits: (id: number, body: CreditAdjust) => api<CreditBalance>(`/users/${id}/credits`, { body }),
  ledger: (id: number, query: ListParams = {}) => api<List<CreditEntry>>(`/users/${id}/credits/ledger`, { query }),
}

export const groupsApi = {
  list: list<UserGroup>('/user-groups'),
  create: (body: UserGroupCreate) => api<UserGroup>('/user-groups', { body }),
  update: (id: number, body: Partial<UserGroupCreate>) => patch<UserGroup>(`/user-groups/${id}`, body),
  remove: (id: number) => del(`/user-groups/${id}`),
  permissions: () => api<{ data: Permission[] }>('/system/permissions').then((r) => r.data),
}

/** Staff roles (admin groups). Same rows as groupsApi, with the escalation rules of /roles. */
export const rolesApi = {
  list: list<UserGroup>('/roles'),
  create: (body: RoleCreate) => api<UserGroup>('/roles', { body }),
  update: (id: number, body: RoleUpdate) => patch<UserGroup>(`/roles/${id}`, body),
  remove: (id: number) => del(`/roles/${id}`),
  clone: (id: number, name: string) => api<UserGroup>(`/roles/${id}/clone`, { body: { name } }),
}

export const packagesApi = {
  list: list<Package>('/packages'),
  create: (body: PackageCreate) => api<Package>('/packages', { body }),
  update: (id: number, body: Partial<PackageCreate>) => patch<Package>(`/packages/${id}`, body),
  remove: (id: number) => del(`/packages/${id}`),
}

export const connectionsApi = {
  list: list<Connection>('/connections'),
  kill: (sessionId: string) => del(`/connections/${sessionId}`),
  killMany: (body: { session_ids?: string[]; line_ids?: number[]; ip?: string }) =>
    api<{ killed: number }>('/connections/kill', { body }),
  fingerprint: (body: FingerprintRequest) => api<{ sent: number }>('/connections/fingerprint', { body }),
}

export const opsNodesApi = {
  list: list<Node>('/nodes'),
  get: (id: number) => api<Node>(`/nodes/${id}`),
  update: (id: number, body: Partial<NodeUpdate>) => patch<Node>(`/nodes/${id}`, body),
  remove: (id: number, force = false) =>
    api<void>(`/nodes/${id}`, { method: 'DELETE', query: { force: force || undefined } }),
  stats: (id: number, from?: string, to?: string) => api<NodeStats>(`/nodes/${id}/stats`, { query: { from, to } }),
  processes: (id: number) => api<{ data: Process[] }>(`/nodes/${id}/processes`).then((r) => r.data),
  /** Every process of every machine, one entry per machine (GET /processes). */
  allProcesses: () => api<{ generated_at: string; machines: ProcessMachine[] }>('/processes'),
  tuning: (id: number) => api<{ data: TuningSuggestion[] }>(`/nodes/${id}/tuning`).then((r) => r.data),
  streams: (id: number, query: ListParams = {}) => api<List<NodeStreamRow>>(`/nodes/${id}/streams`, { query }),
  systemTuning: (id: number) => api<NodeSystemTuning>(`/nodes/${id}/system-tuning`),
  /** Stops a ghost ffmpeg on the node's machine (SIGTERM, then SIGKILL after 3 s). */
  killProcess: (id: number, pid: number) => api<void>(`/nodes/${id}/processes/${pid}/kill`, { method: 'POST' }),
  /** Runs the capacity test on the node again (about 20 s). */
  capacityTest: (id: number) => api<NodeCapacity>(`/nodes/${id}/capacity-test`, { method: 'POST' }),
  setPortSpeed: (id: number, port_mbps: number) => api<NodeCapacity>(`/nodes/${id}/port-speed`, { method: 'PUT', body: { port_mbps } }),
  /** Gradual update of the server: two versions run while viewers move. */
  rolloutStart: (id: number, finish_time: string | null) => api<Node>(`/nodes/${id}/update`, { method: 'POST', body: { finish_time } }),
  rolloutSchedule: (id: number, finish_time: string | null) => api<Node>(`/nodes/${id}/update`, { method: 'PATCH', body: { finish_time } }),
  rolloutDiscard: (id: number) => api<Node>(`/nodes/${id}/update`, { method: 'DELETE' }),
  rolloutFinish: (id: number) => api<Node>(`/nodes/${id}/update/finish`, { method: 'POST' }),
  rolloutRevert: (id: number) => api<Node>(`/nodes/${id}/update/revert`, { method: 'POST' }),
  /** Asks for one more ffmpeg version; the outcome comes in node.inventory.ffmpeg_install.job. */
  installFfmpeg: (id: number, version: string) => api<void>(`/nodes/${id}/ffmpeg`, { method: 'POST', body: { version } }),
  removeFfmpeg: (id: number, version: string) => api<void>(`/nodes/${id}/ffmpeg/${version}`, { method: 'DELETE' }),
  programs: (id: number) => api<NodePrograms>(`/nodes/${id}/programs`),
  installPython: (id: number, version: string) => api<void>(`/nodes/${id}/python`, { method: 'POST', body: { version } }),
  removePython: (id: number, version: string) => api<void>(`/nodes/${id}/python/${version}`, { method: 'DELETE' }),
  applyTuning: (id: number) => api<{ request_id: string }>(`/nodes/${id}/system-tuning/apply`, { method: 'POST' }),
  domains: (id: number) => api<NodeDomains>(`/nodes/${id}/domains`),
  createJoinToken: (body: JoinTokenCreate) => api<JoinToken>('/node-join-tokens', { body }),
  joinTokens: () => api<{ data: JoinToken[] }>('/node-join-tokens').then((r) => r.data),
  revokeJoinToken: (id: number) => del(`/node-join-tokens/${id}`),
  sshHostKey: (body: { host: string; port?: number }) => api<SSHHostKey>('/nodes/ssh/host-key', { body }),
  sshCheck: (body: SSHCheckRequest) => api<SSHCheckResult>('/nodes/ssh/check', { body }),
  setups: () => api<{ data: NodeSetup[] }>('/node-setups').then((r) => r.data),
  setup: (id: number) => api<NodeSetup>(`/node-setups/${id}`),
  retrySetup: (id: number) => api<NodeSetup>(`/node-setups/${id}/retry`, { method: 'POST' }),
  closeSetup: (id: number) => del(`/node-setups/${id}`),
  sshInstall: (body: SSHInstallRequest) => api<{ id: string; join_token_id: number }>('/nodes/ssh/install', { body }),
  sshInstallStatus: (id: string, from: number) => api<SSHInstallJob>(`/nodes/ssh/install/${id}?from=${from}`),
  explain: (body: AiExplainRequest) => api<AiExplanation>('/ai/explain', { body }),
}

export const securityApi = {
  tailscale: () => api<TailscaleStatus>('/security/tailscale'),
  tailscaleAction: (action: 'install' | 'login', body: { password: string; totp_code: string }) =>
    api<TailscaleStatus>(`/security/tailscale/${action}`, { body }),
  ips: list<BlockedIp>('/security/blocked-ips'),
  addIp: (body: BlockedIpCreate) => api<BlockedIp>('/security/blocked-ips', { body }),
  removeIp: (id: number) => del(`/security/blocked-ips/${id}`),
  countries: () => api<{ data: BlockedCountry[] }>('/security/blocked-countries').then((r) => r.data),
  setCountries: (countries: BlockedCountry[]) =>
    api<{ data: BlockedCountry[] }>('/security/blocked-countries', { method: 'PUT', body: { countries } }),
  removeCountry: (code: string) => del(`/security/blocked-countries/${code}`),
  asns: () => api<{ data: BlockedAsn[] }>('/security/blocked-asns').then((r) => r.data),
  addAsn: (body: BlockedAsn) => api<BlockedAsn>('/security/blocked-asns', { body }),
  removeAsn: (asn: number) => del(`/security/blocked-asns/${asn}`),
  userAgents: list<BlockedUserAgent>('/security/blocked-user-agents'),
  addUserAgent: (body: BlockedUserAgentCreate) => api<BlockedUserAgent>('/security/blocked-user-agents', { body }),
  removeUserAgent: (id: number) => del(`/security/blocked-user-agents/${id}`),
  loginAttempts: list<LoginAttempt>('/security/login-attempts'),
}

/** Owner only. Every change needs the password and a 2FA code. */
export const databaseApi = {
  status: () => api<DatabaseSecurity>('/security/database'),
  grant: (body: DatabaseAccessCreate) => api<DatabaseAccessCreated>('/security/database/accesses', { body }),
  revoke: (id: number, body: Reauth) => api<void>(`/security/database/accesses/${id}/revoke`, { body }),
  localAuth: (mode: 'peer' | 'password', body: Reauth) =>
    api<{ restarting?: boolean }>('/security/database/local-auth', { method: 'PUT', body: { mode, ...body } }),
  redisPassword: (body: Reauth) => api<{ restarting?: boolean }>('/security/redis/password', { body }),
}

/** Owner only: services of the panel server and a machine restart. Password and 2FA code each time. */
export const hostApi = {
  services: () => api<{ data: HostService[] }>('/system/host/services').then((r) => r.data),
  restart: (name: string, body: Reauth) => api<{ restarting?: boolean }>(`/system/host/services/${name}/restart`, { body }),
  reboot: (body: Reauth) => api<{ restarting?: boolean }>('/system/host/reboot', { body: { confirm: 'REBOOT', ...body } }),
  update: () => api<PanelUpdate>('/system/update'),
  startUpdate: (body: Reauth) => api<{ version: string }>('/system/update', { body }),
  /** Streaming servers: restart bs-node, or reboot the machine. */
  nodeRestart: (id: number, body: Reauth) => api<{ restarting?: boolean }>(`/system/nodes/${id}/restart`, { body }),
  nodeReboot: (id: number, body: Reauth) => api<{ restarting?: boolean }>(`/system/nodes/${id}/reboot`, { body: { confirm: 'REBOOT', ...body } }),
}

export const ticketsApi = {
  list: list<Ticket>('/tickets'),
  get: (id: number) => api<Ticket>(`/tickets/${id}`),
  create: (body: TicketCreate) => api<Ticket>('/tickets', { body }),
  update: (id: number, body: TicketUpdate) => patch<Ticket>(`/tickets/${id}`, body),
  reply: (id: number, body: string) => api<TicketMessage>(`/tickets/${id}/messages`, { body: { body } }),
}

export const backupsApi = {
  list: list<Backup>('/backups'),
  create: (body: { include_history?: boolean; note?: string } = {}) => api<Backup>('/backups', { body }),
  remove: (id: number) => del(`/backups/${id}`),
  /** Needs the password again, plus a TOTP or recovery code when 2FA is on. */
  restore: (id: number, body: { password: string; totp_code?: string }) =>
    api<void>(`/backups/${id}/restore`, { body: { confirm: 'RESTORE', ...body } }),
  upload: (file: File) => {
    const body = new FormData()
    body.append('file', file)
    return api<Backup>('/backups/upload', { body })
  },
  /** Fetches with the bearer token and saves the file (a plain link would not carry the token). */
  download: async (b: Backup) => {
    const blob = await api<Blob>(`/backups/${b.id}/download`, {
      headers: { Accept: 'application/octet-stream' },
      blob: true,
    })
    const url = URL.createObjectURL(blob)
    Object.assign(document.createElement('a'), { href: url, download: b.filename }).click()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  },
}

export const settingsApi = {
  all: () => api<Settings>('/settings'),
  update: <G extends SettingsGroup>(group: G, body: Partial<Settings[G]>) =>
    patch<Settings[G]>(`/settings/${group}`, body),
  cloudflare: () => api<CloudflareStatus>('/cloudflare'),
  updateCloudflare: (body: {
    zone_id?: string
    panel_record?: string | null
    panel_proxied?: boolean
    auto_sync?: boolean
    domains?: CloudflareDomain[]
  }) => patch<CloudflareStatus>('/cloudflare', body),
  setCloudflareToken: (api_token: string, email: string) =>
    api<CloudflareStatus>('/cloudflare/token', { method: 'PUT', body: { api_token, email } }),
  removeCloudflareToken: () => del('/cloudflare/token'),
  addCloudflareAccount: (body: { label: string; email?: string; api_token: string }) => api<CloudflareStatus>('/cloudflare/accounts', { method: 'POST', body }),
  removeCloudflareAccount: (id: string) => del(`/cloudflare/accounts/${encodeURIComponent(id)}`),
  cloudflareZones: () => api<{ data: CloudflareZone[] }>('/cloudflare/zones').then((r) => r.data),
  /** Tests the key and adds missing domains to Cloudflare before a save. node_id marks a server's streaming host. */
  cloudflarePrepare: (hosts: { host: string; node_id?: number }[]) =>
    api<{ connected: boolean; pending: { name: string; status: string; name_servers: string[] }[] }>('/cloudflare/prepare', { body: { hosts } }),
  cloudflareSync: (dry_run: boolean) => api<{ changes: CloudflareChange[] }>('/cloudflare/sync', { body: { dry_run } }),
  certificates: () => api<{ data: Certificate[] }>('/certificates').then((r) => r.data),
  issueCertificate: (body: Certificate) => api<Certificate>('/certificates', { body }),
  renewCertificate: (id: number) => api<Certificate>(`/certificates/${id}/renew`, { method: 'POST' }),
  removeCertificate: (id: number) => del(`/certificates/${id}`),
  geoip: () => api<GeoIPStatus>('/geoip'),
  updateGeoip: (body: {
    provider?: 'dbip' | 'maxmind'
    maxmind_account_id?: string
    maxmind_license_key?: string | null
  }) => patch<GeoIPStatus>('/geoip', body),
  runGeoipUpdate: () => api<GeoIPStatus>('/geoip/update', { method: 'POST' }),
  lookupGeoip: (ip: string) => api<GeoIPLookup>(`/geoip/lookup?ip=${encodeURIComponent(ip)}`),
  ai: () => api<AiSettings>('/ai/settings'),
  updateAi: (body: AiSettings) => patch<AiSettings>('/ai/settings', body),
  apiKeys: list<ApiKey>('/api-keys'),
  createApiKey: (body: ApiKeyCreate) => api<ApiKeyCreated>('/api-keys', { body }),
  updateApiKey: (id: number, body: ApiKeyUpdate) => patch<ApiKey>(`/api-keys/${id}`, body),
  removeApiKey: (id: number) => del(`/api-keys/${id}`),
  rotateApiKey: (id: number, grace_seconds = 0) =>
    api<ApiKeyCreated>(`/api-keys/${id}/rotate`, { body: { grace_seconds } }),
  legacyApi: () => api<LegacyApi>('/legacy-api'),
  updateLegacyApi: (enabled: boolean) => patch<LegacyApi>('/legacy-api', { enabled }),
  rotateApiKeyCode: (id: number) => api<ApiKey>(`/api-keys/${id}/rotate-code`, { method: 'POST' }),
  audit: list<AuditEntry>('/audit-log'),
  cacheStats: () => api<CacheStats>('/cache/stats'),
  flushCache: (targets: CacheTarget[]) => api<{ flushed: string[] }>('/cache/flush', { body: { targets } }),
  version: () => api<SystemVersion>('/system/version'),
  license: () => api<LicenseStatus>('/license'),
  activateLicense: (license_key?: string) => api<LicenseStatus>('/license/activate', { body: license_key ? { license_key } : {} }),
}

export const accountApi = {
  changePassword: (body: PasswordChange) => api<void>('/me/password', { body }),
  sessions: () => api<{ data: Session[] }>('/me/sessions').then((r) => r.data),
  revokeSession: (id: string) => del(`/me/sessions/${id}`),
  enroll2fa: () => api<TotpEnrollment>('/auth/2fa/enroll', { method: 'POST' }),
  verify2fa: (code: string) => api<RecoveryCodes>('/auth/2fa/verify', { body: { code } }),
  disable2fa: (password: string, code: string) => api<void>('/auth/2fa/disable', { body: { password, code } }),
  newRecoveryCodes: (code: string) => api<RecoveryCodes>('/auth/2fa/recovery-codes', { body: { code } }),
}

export type FingerprintRequest = paths['/connections/fingerprint']['post']['requestBody']['content']['application/json']
