import { BASE } from '@/config/base'
import { createRouter, createWebHistory, type LocationQuery, type RouteMeta, type RouteRecordRaw } from 'vue-router'
import { toast } from 'vue-sonner'
import { setupApi } from '@/api/setup'
import type { Role } from '@/api/types'
import { shouldShowWelcome } from '@/composables/useWelcome'
import { adminNav, allNavRoutes, resellerNav } from '@/config/navigation'
import { i18n } from '@/i18n'
import { syncModules } from '@/modules/sdk'
import { DEMO, useAuthStore } from '@/stores/auth'
import { contentPages, contentRoutes } from './content'
import { opsPages, opsRoutes } from './ops'

declare module 'vue-router' {
  interface RouteMeta {
    /** Route can be opened without a session. */
    public?: boolean
    /** Roles allowed. Missing means any signed-in user. */
    roles?: Role[]
    /** Nav name, used for the title and breadcrumbs (nav.<name> / navReseller.<name>). */
    nav?: string
    /** Parent nav name for breadcrumbs on detail pages, e.g. a stream editor under "streams". */
    parent?: string
    /** Page shape shown while the route chunk loads. Default: table, or form for detail pages. */
    skeleton?: 'table' | 'grid' | 'form' | 'detail' | 'dashboard'
  }
}

/** Pages that exist. Every other nav item gets the placeholder page until someone builds it. */
const pages: Record<string, () => Promise<unknown>> = {
  dashboard: () => import('@/pages/dashboard/DashboardPage.vue'),
  ...opsPages,
  ...contentPages,
  massDelete: () => import('@/pages/tools/MassDeletePage.vue'),
  massEdit: () => import('@/pages/tools/MassEditPage.vue'),
  channelOrder: () => import('@/pages/tools/ChannelOrderPage.vue'),
  streamTools: () => import('@/pages/tools/StreamToolsPage.vue'),
  quickTools: () => import('@/pages/tools/QuickToolsPage.vue'),
  vodAccounts: () => import('@/pages/tools/VodAccountsPage.vue'),
  pricing: () => import('@/pages/tools/PricingPage.vue'),
  xuiMigration: () => import('@/pages/tools/XuiMigrationPage.vue'),
}

/** Loading shape per nav page, for pages that are not a table. */
const skeletons: Record<string, RouteMeta['skeleton']> = {
  dashboard: 'dashboard',
  bandwidth: 'dashboard',
  channelHealth: 'dashboard',
  clientHealth: 'dashboard',
  movies: 'grid',
  newLine: 'form',
  channelOrder: 'form',
  streamTools: 'grid',
  vodAccounts: 'form',
  pricing: 'form',
  quickTools: 'grid',
  ...Object.fromEntries(['settings', 'domains', 'ai', 'license', 'cache', 'account'].map((n) => [n, 'form' as const])),
}

const appChildren: RouteRecordRaw[] = allNavRoutes().map(({ item, roles }) => ({
  path: item.path === '/' ? '' : item.path.slice(1),
  name: item.name,
  component: pages[item.name] ?? (() => import('@/pages/PlaceholderPage.vue')),
  meta: { roles, nav: item.name, skeleton: skeletons[item.name] },
}))

const routes: RouteRecordRaw[] = [
  // Each auth page gets its own parent record, so '/' never matches the auth layout.
  ...(
    [
      ['/login', 'login', () => import('@/pages/auth/LoginPage.vue')],
      ['/forgot-password', 'forgot', () => import('@/pages/auth/ForgotPasswordPage.vue')],
    ] as const
  ).map(([path, name, component]) => ({
    path,
    component: () => import('@/layouts/AuthLayout.vue'),
    children: [{ path: '', name, component, meta: { public: true } }],
  })),
  {
    path: '/password-required',
    component: () => import('@/layouts/AuthLayout.vue'),
    children: [{ path: '', name: 'passwordRequired', component: () => import('@/pages/auth/PasswordRequiredPage.vue') }],
  },
  {
    path: '/2fa-required',
    component: () => import('@/layouts/AuthLayout.vue'),
    children: [{ path: '', name: 'twofaRequired', component: () => import('@/pages/auth/TwoFactorRequiredPage.vue') }],
  },
  {
    // Outside the app layout on purpose: the onboarding tour starts only once the user is back.
    path: '/welcome',
    name: 'welcome',
    component: () => import('@/pages/welcome/WelcomePage.vue'),
  },
  {
    path: '/setup',
    name: 'setup',
    component: () => import('@/pages/setup/SetupWizard.vue'),
    meta: { public: true },
  },
  {
    path: '/',
    // Named so modules can add their pages under the app layout (router.addRoute('app', ...)).
    name: 'app',
    component: () => import('@/layouts/AppLayout.vue'),
    children: [
      ...appChildren,
      ...opsRoutes,
      ...contentRoutes,
      ...(import.meta.env.DEV || import.meta.env.VITE_DEMO === 'true'
        ? [{ path: 'dev/components', name: 'devComponents', component: () => import('@/pages/dev/ComponentsPage.vue') }]
        : []),
      { path: ':pathMatch(.*)*', name: 'notFound', component: () => import('@/pages/NotFoundPage.vue') },
    ],
  },
]

export const router = createRouter({
  history: createWebHistory(BASE),
  routes,
  scrollBehavior: (_to, _from, saved) => saved ?? { top: 0 },
})

let setupChecked = false
let setupDone = true

router.beforeEach(async (to) => {
  const auth = useAuthStore()

  if (!setupChecked) {
    setupChecked = true
    if (!DEMO) {
      try {
        setupDone = (await setupApi.status()).setup_complete
      } catch {
        // Backend down or old version: do not lock people out of the login page.
        setupDone = true
      }
    }
  }
  if (!setupDone && to.name !== 'setup') return { name: 'setup' }
  if (setupDone && to.name === 'setup' && !DEMO) return { path: '/' }

  await auth.init()

  if (to.meta.public) {
    if (auth.isAuthenticated && to.name === 'login') return { path: '/' }
    return true
  }
  if (!auth.isAuthenticated) return { name: 'login', query: to.fullPath === '/' ? {} : { redirect: to.fullPath } }
  // Forced new password (XUI migration, short legacy password): checked before 2FA, like the server.
  if (auth.user?.password_change_required && to.name !== 'passwordRequired')
    return { name: 'passwordRequired', query: to.fullPath === '/' ? {} : { redirect: to.fullPath } }
  if (!auth.user?.password_change_required && to.name === 'passwordRequired') return { path: '/' }
  // Forced 2FA: the server refuses everything else until it is on, so there is nowhere else to go.
  if (auth.user?.totp_required && to.name !== 'twofaRequired')
    return { name: 'twofaRequired', query: to.fullPath === '/' ? {} : { redirect: to.fullPath } }
  if (!auth.user?.totp_required && to.name === 'twofaRequired') return { path: '/' }
  // Modules (admins only) add routes when they load: a deep link to one of their pages resolves again.
  if (!DEMO && (await syncModules(router, auth.role === 'admin')) && to.name === 'notFound') return to.fullPath
  if (to.meta.roles && auth.role && !to.meta.roles.includes(auth.role)) {
    // Say why instead of silently landing on the home page.
    // On a first load the app mounts (and the toaster subscribes) only after this navigation.
    void router.isReady().then(() => setTimeout(() => toast.info(i18n.global.t('notFound.adminOnly'))))
    return { path: '/' }
  }
  // The role lacks the page's permission (same rule as the menu). The server refuses the data anyway.
  // Detail pages follow their parent; the own profile sits under settings only for breadcrumbs.
  const navName = to.meta.nav ?? (to.name === 'profile' ? undefined : to.meta.parent)
  const item = navName ? (auth.role === 'reseller' ? resellerNav : adminNav).flatMap((g) => g.items).find((i) => i.name === navName) : undefined
  if (item?.permission && !auth.can(item.permission)) {
    void router.isReady().then(() => setTimeout(() => toast.info(i18n.global.t('notFound.noPermission'))))
    return { path: '/' }
  }
  // First time on the dashboard (right after setup): the welcome screen comes first, once.
  if (to.name === 'dashboard' && shouldShowWelcome()) return { name: 'welcome' }
  return true
})

// Lists keep search, filters, sort and page in the URL. Coming back from one of their detail pages
// (Back, save, breadcrumb) to the bare list path brings that view back.
const lastList = new Map<string, LocationQuery>()
router.beforeEach((to, from) => {
  if (!from.meta.parent && from.path !== to.path) {
    if (Object.keys(from.query).length) lastList.set(from.path, from.query)
    else lastList.delete(from.path)
  }
  const saved = lastList.get(to.path)
  if (from.meta.parent && !to.meta.parent && saved && !Object.keys(to.query).length) return { path: to.path, query: saved, hash: to.hash }
})

/** Called by the wizard when setup finishes, so the guard stops redirecting to /setup. */
export function markSetupDone() {
  setupDone = true
}

// After a deploy, an open tab may ask for a chunk that no longer exists.
// Load the new version once instead of leaving a blank page.
router.onError((err, to) => {
  const msg = String((err as Error)?.message ?? err)
  if (!/dynamically imported module|Importing a module script failed|Failed to fetch/i.test(msg)) return
  try {
    if (sessionStorage.getItem('bs-chunk-reload') === to.fullPath) return
    sessionStorage.setItem('bs-chunk-reload', to.fullPath)
  } catch {
    // no storage: still try once
  }
  window.location.assign(router.resolve(to.fullPath).href) // keeps the access code base
})
router.afterEach(() => {
  try {
    sessionStorage.removeItem('bs-chunk-reload')
  } catch {
    // ignore
  }
})
