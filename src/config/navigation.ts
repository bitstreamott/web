import {
  Activity,
  BadgeCheck,
  Ban,
  BellRing,
  Bot,
  CalendarClock,
  CircleUser,
  Clapperboard,
  Coins,
  Calculator,
  Cpu,
  Database,
  DatabaseBackup,
  Film,
  Gauge,
  Globe,
  Hammer,
  HeartPulse,
  MonitorX,
  Import,
  History,
  House,
  IdCard,
  KeyRound,
  Layers,
  LayoutDashboard,
  LifeBuoy,
  ListOrdered,
  ListVideo,
  LockKeyhole,
  Network,
  Package,
  PencilLine,
  Power,
  Puzzle,
  Radio,
  ScrollText,
  Server,
  Settings,
  Shield,
  Store,
  Tags,
  Trash2,
  Tv,
  UserCog,
  UserPlus,
  Users,
  Waypoints,
  Wrench,
  Zap,
} from '@lucide/vue'
import type { Component } from 'vue'
import type { Role } from '@/api/types'
import { moduleSlot } from '@/modules/sdk'

/**
 * Single source of truth for menus, routes without a page yet, breadcrumbs,
 * the command palette and the tour.
 */
export interface NavItem {
  /** Route name. Also the i18n key suffix: nav.<name>. */
  name: string
  path: string
  icon: Component
  /** Hidden unless the user's role has this permission. The server checks again; this only tidies the menu. */
  permission?: string
  /** data-tour anchor used by the onboarding tour. */
  tour?: string
  /** Shown in the phone bottom bar (reseller only, max 4 plus "More"). */
  bottomBar?: boolean
  /** Route kept (links, palette, breadcrumbs) but left out of the side menu: it lives inside Settings. */
  menuHidden?: boolean
  /** With menuHidden: the menu item it lives in (lit when it is open). Default /settings. */
  menuParent?: string
}

export interface NavGroup {
  /** i18n key suffix: navGroup.<id> */
  id: string
  items: NavItem[]
}

export const adminNav: NavGroup[] = [
  {
    id: 'overview',
    items: [
      { name: 'dashboard', path: '/', icon: LayoutDashboard },
      { name: 'alerts', path: '/alerts', icon: BellRing, permission: 'stats:read' },
      { name: 'channelHealth', path: '/channel-health', icon: HeartPulse, permission: 'stats:read' },
      { name: 'clientHealth', path: '/client-health', icon: MonitorX, permission: 'stats:read', menuHidden: true, menuParent: '/channel-health' },
      { name: 'tickets', path: '/tickets', icon: LifeBuoy, permission: 'tickets:read' },
    ],
  },
  {
    id: 'content',
    items: [
      { name: 'streams', path: '/streams', icon: Tv, tour: 'nav-streams', permission: 'streams:read' },
      { name: 'createdChannels', path: '/created-channels', icon: ListVideo, permission: 'channels_247' },
      { name: 'movies', path: '/movies', icon: Film, permission: 'vod:read' },
      { name: 'series', path: '/series', icon: Clapperboard, permission: 'vod:read' },
      { name: 'radio', path: '/radio', icon: Radio, permission: 'streams:read' },
      { name: 'categories', path: '/categories', icon: Tags, permission: 'catalog:read' },
      { name: 'bouquets', path: '/bouquets', icon: Layers, permission: 'catalog:read' },
    ],
  },
  {
    id: 'clients',
    items: [
      { name: 'lines', path: '/lines', icon: Users, tour: 'nav-lines', permission: 'lines:read' },
      { name: 'connections', path: '/connections', icon: Activity, permission: 'connections:read' },
      { name: 'connectionHistory', path: '/connections/history', icon: History, permission: 'stats:read' },
    ],
  },
  {
    id: 'resellers',
    items: [
      { name: 'resellers', path: '/resellers', icon: Store, permission: 'users:read' },
      { name: 'packages', path: '/packages', icon: Package, permission: 'packages:read' },
      { name: 'credits', path: '/credits', icon: Coins, permission: 'users:read' },
      { name: 'groups', path: '/groups', icon: UserCog, permission: 'users:read' },
    ],
  },
  {
    id: 'servers',
    items: [
      { name: 'nodes', path: '/nodes', icon: Server, tour: 'nav-nodes', permission: 'nodes:read' },
      { name: 'panelEdges', path: '/panel-proxies', icon: Waypoints, permission: 'nodes:read' },
      { name: 'processes', path: '/processes', icon: Cpu, permission: 'nodes:read' },
      { name: 'bandwidth', path: '/bandwidth', icon: Gauge, permission: 'stats:read' },
    ],
  },
  {
    id: 'tools',
    items: [
      { name: 'massDelete', path: '/tools/mass-delete', icon: Trash2, permission: 'tools:write' },
      { name: 'massEdit', path: '/tools/mass-edit', icon: PencilLine, permission: 'tools:write' },
      { name: 'channelOrder', path: '/tools/channel-order', icon: ListOrdered, permission: 'tools:write' },
      { name: 'streamTools', path: '/tools/streams', icon: Wrench, permission: 'tools:write' },
      { name: 'quickTools', path: '/tools/quick', icon: Hammer, permission: 'tools:write' },
      { name: 'vodAccounts', path: '/tools/vod-accounts', icon: KeyRound, permission: 'vod:write' },
      { name: 'pricing', path: '/tools/pricing', icon: Calculator, permission: 'tools:write' },
      { name: 'xuiMigration', path: '/tools/xui-migration', icon: Import, permission: 'imports:write' },
    ],
  },
  {
    id: 'system',
    items: [
      { name: 'settings', path: '/settings', icon: Settings, permission: 'settings:read' },
      // One menu item; the pages below open inside it with their own side list (pages/security/SecurityHub.vue).
      { name: 'security', path: '/security', icon: Shield, permission: 'security:read' },
      { name: 'blockedIps', path: '/security/ips', icon: Ban, permission: 'security:read', menuHidden: true, menuParent: '/security' },
      { name: 'blockedGeo', path: '/security/geo', icon: Globe, permission: 'security:read', menuHidden: true, menuParent: '/security' },
      { name: 'tailscale', path: '/security/tailscale', icon: Network, permission: 'security:read', menuHidden: true, menuParent: '/security' },
      { name: 'database', path: '/security/database', icon: Database, permission: 'security:write', menuHidden: true, menuParent: '/security' },
      { name: 'apiKeys', path: '/security/api-keys', icon: KeyRound, permission: 'apikeys:read', menuHidden: true },
      { name: 'auditLog', path: '/security/audit', icon: ScrollText, permission: 'audit:read', menuHidden: true },
      { name: 'admins', path: '/security/admins', icon: UserCog, permission: 'users:read', menuHidden: true, menuParent: '/security' },
      { name: 'roles', path: '/security/roles', icon: IdCard, permission: 'roles:read', menuHidden: true, menuParent: '/security' },
      { name: 'domains', path: '/settings/domains', icon: LockKeyhole, permission: 'settings:read', menuHidden: true },
      { name: 'ai', path: '/settings/ai', icon: Bot, permission: 'settings:read', menuHidden: true },
      { name: 'tmdb', path: '/settings/tmdb', icon: Film, permission: 'settings:read', menuHidden: true },
      { name: 'logs', path: '/logs', icon: ScrollText, permission: 'logs:read' },
      { name: 'backups', path: '/backups', icon: DatabaseBackup, permission: 'backups:read' },
      { name: 'cache', path: '/cache', icon: Zap, permission: 'settings:read', menuHidden: true },
      { name: 'hostControl', path: '/system/server', icon: Power, permission: 'nodes:write', menuHidden: true },
      { name: 'license', path: '/license', icon: BadgeCheck, permission: 'system:read', menuHidden: true },
      { name: 'modules', path: '/modules', icon: Puzzle, permission: 'modules:read' },
    ],
  },
]

// Reseller routes reuse admin paths where the entity is the same (lines, connections, credits, tickets),
// so the router has one record per path. The labels differ ("Clients" instead of "Lines").
export const resellerNav: NavGroup[] = [
  {
    id: 'sales',
    items: [
      { name: 'dashboard', path: '/', icon: House, bottomBar: true },
      { name: 'lines', path: '/lines', icon: Users, bottomBar: true, tour: 'nav-lines' },
      { name: 'newLine', path: '/lines/new', icon: UserPlus, bottomBar: true, tour: 'new-line' },
      { name: 'expiring', path: '/lines/expiring', icon: CalendarClock, bottomBar: true, tour: 'nav-expiring' },
      { name: 'connections', path: '/connections', icon: Activity },
    ],
  },
  {
    id: 'account',
    items: [
      { name: 'credits', path: '/credits', icon: Coins },
      { name: 'logs', path: '/logs', icon: ScrollText, permission: 'logs:read' },
      { name: 'subResellers', path: '/sub-resellers', icon: Network, permission: 'users:read' },
      { name: 'tickets', path: '/tickets', icon: LifeBuoy },
      { name: 'account', path: '/account', icon: CircleUser, tour: 'nav-account' },
    ],
  },
]

/** A module with its own menu (sdk.menu) gets one item, and its pages live inside it. */
function modulePageItems(): NavItem[] {
  const pages = moduleSlot('page')
  return pages.flatMap((e, i) => {
    const item: NavItem = { name: e.key, path: e.path!, icon: e.def.icon ?? Puzzle }
    const menu = moduleSlot('menu').find((m) => m.module === e.module)
    if (!menu) return [item]
    const first = pages.findIndex((p) => p.module === e.module)
    const inside = { ...item, menuHidden: true, menuParent: pages[first]!.path }
    // The module item comes first: it wins over the page with the same address.
    return i === first ? [{ name: `mod_${e.module}`, path: item.path, icon: menu.def.icon ?? item.icon }, inside] : [inside]
  })
}

export function navFor(role: Role | null, can: (p: string) => boolean): NavGroup[] {
  // Pages added by modules (admins only, see src/modules/sdk.ts). Reactive: callers read this in a computed.
  const modulePages: NavGroup[] = role === 'admin' && can('modules:read') && moduleSlot('page').length
    ? [{ id: 'modules', items: modulePageItems() }]
    : []
  const groups = role === 'reseller' ? resellerNav : adminNav.flatMap((g) => (g.id === 'servers' ? [...modulePages, g] : [g]))
  return groups
    .map((g) => ({ ...g, items: g.items.filter((i) => !i.permission || can(i.permission)) }))
    .filter((g) => g.items.length > 0)
}

/** i18n key for a nav label. Resellers see client-oriented words for shared entities. */
export function navLabelKey(name: string, role: Role | null): string {
  return role === 'reseller' ? `navReseller.${name}` : `nav.${name}`
}

/** Every route that exists, with the roles allowed to open it. */
export function allNavRoutes(): { item: NavItem; roles: Role[] }[] {
  const map = new Map<string, { item: NavItem; roles: Role[] }>()
  for (const [role, groups] of [
    ['admin', adminNav],
    ['reseller', resellerNav],
  ] as const) {
    for (const item of groups.flatMap((g) => g.items)) {
      const found = map.get(item.path)
      if (found) found.roles.push(role)
      else map.set(item.path, { item, roles: [role] })
    }
  }
  return [...map.values()]
}
