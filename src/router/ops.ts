import type { RouteRecordRaw } from 'vue-router'

/**
 * Operations and business pages: nav item name -> page component.
 * Several nav items share one page (the page reads route.name to pick a tab or preset).
 */
const lines = () => import('@/pages/lines/LinesPage.vue')
const users = () => import('@/pages/users/UsersPage.vue')
const security = () => import('@/pages/security/SecurityHub.vue')
const settings = () => import('@/pages/settings/SettingsPage.vue')
const profile = () => import('@/pages/account/ProfilePage.vue')

export const opsPages: Record<string, () => Promise<unknown>> = {
  lines,
  expiring: lines,
  newLine: () => import('@/pages/lines/NewLinePage.vue'),
  connections: () => import('@/pages/connections/ConnectionsPage.vue'),
  connectionHistory: () => import('@/pages/connections/HistoryPage.vue'),
  channelHealth: () => import('@/pages/channel-health/ChannelHealthPage.vue'),
  clientHealth: () => import('@/pages/client-health/ClientHealthPage.vue'),
  alerts: () => import('@/pages/alerts/AlertsPage.vue'),
  processes: () => import('@/pages/nodes/ProcessesPage.vue'),
  hostControl: () => import('@/pages/nodes/HostControlPage.vue'),
  bandwidth: () => import('@/pages/stats/BandwidthPage.vue'),
  resellers: users,
  admins: security,
  subResellers: users,
  groups: () => import('@/pages/users/GroupsPage.vue'),
  roles: security,
  credits: () => import('@/pages/users/CreditsPage.vue'),
  packages: () => import('@/pages/packages/PackagesPage.vue'),
  nodes: () => import('@/pages/nodes/NodesPage.vue'),
  panelEdges: () => import('@/pages/edges/PanelEdgesPage.vue'),
  security,
  blockedIps: security,
  blockedGeo: security,
  database: security,
  tailscale: security,
  tickets: () => import('@/pages/tickets/TicketsPage.vue'),
  backups: () => import('@/pages/backups/BackupsPage.vue'),
  modules: () => import('@/pages/modules/ModulesPage.vue'),
  settings,
  domains: settings,
  ai: settings,
  tmdb: settings,
  cache: settings,
  license: settings,
  apiKeys: settings,
  auditLog: settings,
  account: profile,
  logs: () => import('@/pages/logs/LogsPage.vue'),
}

/** Detail pages that are not in the menu. */
export const opsRoutes: RouteRecordRaw[] = [
  // Resellers create from /lines/new (their menu item). Admins get the same page here.
  { path: 'lines/add', name: 'lineCreate', component: () => import('@/pages/lines/NewLinePage.vue'), meta: { parent: 'lines', roles: ['admin'] } },
  { path: 'lines/:id(\\d+)', name: 'lineEdit', component: () => import('@/pages/lines/LineEditPage.vue'), meta: { parent: 'lines' } },
  { path: 'lines/:id(\\d+)/logs', name: 'lineLogs', component: () => import('@/pages/logs/LogsPage.vue'), meta: { parent: 'lines' } },
  // ?role=admin|reseller picks the kind, from the list it was opened from.
  { path: 'users/new', name: 'userCreate', component: () => import('@/pages/users/UserCreatePage.vue'), meta: { parent: 'resellers' } },
  { path: 'users/:id(\\d+)', name: 'userDetail', component: () => import('@/pages/users/UserDetailPage.vue'), meta: { parent: 'resellers', skeleton: 'detail' } },
  { path: 'nodes/:id(\\d+)', name: 'nodeDetail', component: () => import('@/pages/nodes/NodeDetailPage.vue'), meta: { parent: 'nodes', skeleton: 'detail', roles: ['admin'] } },
  // Two segments on purpose: a three segment path like /nodes/1/edit is taken by the Xtream /user/pass/id short form.
  { path: 'node-settings/:id(\\d+)', name: 'nodeEdit', component: () => import('@/pages/nodes/NodeEditPage.vue'), meta: { parent: 'nodes', roles: ['admin'] } },
  { path: 'packages/:id(\\d+|new)', name: 'packageEdit', component: () => import('@/pages/packages/PackageEditorPage.vue'), meta: { parent: 'packages' } },
  { path: 'tickets/:id(\\d+)', name: 'ticket', component: () => import('@/pages/tickets/TicketPage.vue'), meta: { parent: 'tickets' } },
  { path: 'profile', name: 'profile', component: profile, meta: { parent: 'settings', roles: ['admin'] } },
]
