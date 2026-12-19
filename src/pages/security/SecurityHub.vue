<script setup lang="ts">
import { Ban, Database, Globe, IdCard, Network, UserCog } from '@lucide/vue'
import { computed, defineAsyncComponent, type Component } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute, useRouter } from 'vue-router'
import SkeletonForm from '@/components/common/skeletons/SkeletonForm.vue'
import SkeletonTable from '@/components/common/skeletons/SkeletonTable.vue'
import { useAuthStore } from '@/stores/auth'

/**
 * Security is one menu item: blocked IPs, countries and networks, database, admins and roles open here,
 * each with its own route (/security/...), from a side list like Settings.
 */
const { t } = useI18n()
const route = useRoute()
const router = useRouter()
const auth = useAuthStore()

// Each page shows its skeleton while its code loads; the page then shows its own until the data arrives.
const lazy = (loader: () => Promise<Component>, skel: Component = SkeletonTable) =>
  defineAsyncComponent({ loader: loader as never, loadingComponent: skel, delay: 0 })
const blocks = lazy(() => import('./SecurityPage.vue'))
const PAGES: { name: string; path: string; icon: Component; permission: string; page: Component }[] = [
  { name: 'blockedIps', path: '/security/ips', icon: Ban, permission: 'security:read', page: blocks },
  { name: 'blockedGeo', path: '/security/geo', icon: Globe, permission: 'security:read', page: blocks },
  { name: 'tailscale', path: '/security/tailscale', icon: Network, permission: 'security:read', page: lazy(() => import('./TailscalePage.vue'), SkeletonForm) },
  { name: 'database', path: '/security/database', icon: Database, permission: 'security:write', page: lazy(() => import('./DatabasePage.vue'), SkeletonForm) },
  { name: 'admins', path: '/security/admins', icon: UserCog, permission: 'users:read', page: lazy(() => import('@/pages/users/UsersPage.vue')) },
  { name: 'roles', path: '/security/roles', icon: IdCard, permission: 'roles:read', page: lazy(() => import('@/pages/users/RolesPage.vue')) },
]
const pages = computed(() => PAGES.filter((p) => auth.can(p.permission)))
// /security alone opens the first page the user may see.
const current = computed(() => pages.value.find((p) => p.name === route.name) ?? pages.value[0])
</script>

<template>
  <div class="grid grid-cols-1 gap-6 md:grid-cols-[13rem_minmax(0,1fr)]">
    <nav :aria-label="t('navGroup.security')" class="-mx-4 md:mx-0">
      <ul class="scrollbar-thin flex gap-1.5 overflow-x-auto px-4 pb-1 md:sticky md:top-[calc(var(--sticky-top,3.5rem)+0.5rem)] md:flex-col md:px-0">
        <li v-for="p in pages" :key="p.name" class="shrink-0">
          <button
            type="button"
            :aria-current="current?.name === p.name ? 'page' : undefined"
            :class="[
              'flex h-10 w-full items-center gap-2 rounded-lg px-3 text-sm font-medium whitespace-nowrap transition-colors md:h-9',
              current?.name === p.name ? 'bg-accent text-accent-foreground' : 'border text-muted-foreground hover:bg-muted hover:text-foreground md:border-transparent',
            ]"
            @click="router.push(p.path)"
          >
            <component :is="p.icon" class="size-4 shrink-0" aria-hidden="true" />
            {{ t(`nav.${p.name}`) }}
          </button>
        </li>
      </ul>
    </nav>
    <div class="min-w-0">
      <!-- keyed by page: blocked IPs and countries share one component that reads the route. -->
      <component :is="current.page" v-if="current" :key="current.name" />
    </div>
  </div>
</template>
