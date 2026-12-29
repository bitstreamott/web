<script setup lang="ts">
import { useQuery } from '@tanstack/vue-query'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { RouterLink, useRoute } from 'vue-router'
import ServiceLogo from '@/components/brand/ServiceLogo.vue'
import ServiceMark from '@/components/brand/ServiceMark.vue'
import {
  Sidebar,
  SidebarContent,
  SidebarGroup,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarRail,
  useSidebar,
} from '@/components/ui/sidebar'
import { dashboardApi } from '@/api/ops'
import { pricingApi } from '@/api/pricing'
import { navFor, navLabelKey } from '@/config/navigation'
import { useFormat } from '@/composables/useFormat'

/**
 * Grafite menu: each section has its own colour, shown on the icon and on the
 * active item (light tint plus coloured text). Colours are picked to read on the
 * dark menu in both themes.
 */
const TONE: Record<string, string> = {
  overview: '#f2b84b',
  content: '#7fd1a8',
  clients: '#7cc4f2',
  resellers: '#f4a38a',
  servers: '#b6d97a',
  security: '#f59fb0',
  tools: '#9fb4ff',
  system: '#c3a6ff',
  sales: '#7fd1a8',
  account: '#7cc4f2',
  modules: '#f3a6d0',
}
import { useAuthStore } from '@/stores/auth'

const { t } = useI18n()
const route = useRoute()
const auth = useAuthStore()
const { state, isMobile, setOpenMobile, peek } = useSidebar()
const fmt = useFormat()

// Live numbers on the menu, from the same query as the live strip (shared cache, no extra call).
const live = useQuery({
  queryKey: ['stats', 'summary'],
  queryFn: () => dashboardApi.strip(),
  refetchInterval: 10_000,
  staleTime: 5_000,
  retry: false,
  meta: { silent: true },
  enabled: computed(() => auth.can('stats:read')),
})
function badge(path: string): { on?: string; bad?: string } {
  const d = live.data.value
  if (!d) return {}
  if (path === '/streams' && d.streams_online != null) return { on: fmt.number(d.streams_online), bad: d.streams_offline ? fmt.number(d.streams_offline) : undefined }
  if (path === '/created-channels' && d.created_online != null) return { on: fmt.number(d.created_online), bad: d.created_offline ? fmt.number(d.created_offline) : undefined }
  if (path === '/connections') return { on: fmt.number(d.connections) }
  return {}
}

// A red dot while the owner has not seen prices that changed by themselves.
const news = useQuery({
  queryKey: ['pricing', 'news'],
  queryFn: pricingApi.news,
  refetchInterval: 15 * 60_000,
  staleTime: 60_000,
  retry: false,
  meta: { silent: true },
  enabled: computed(() => auth.role === 'admin' && auth.can('tools:write')),
})
const unread = (path: string) => path === '/tools/pricing' && news.data.value?.unread === true

const allGroups = computed(() => navFor(auth.role, auth.can))
// Pages that live inside Settings stay routable but are not repeated in the menu.
const groups = computed(() =>
  allGroups.value.map((g) => ({ ...g, items: g.items.filter((i) => !i.menuHidden) })).filter((g) => g.items.length > 0),
)

/** Longest matching path wins, so /connections/history does not also light up /connections. */
const activePath = computed(() => {
  const match = (p: string) => (p === '/' ? route.path === '/' : route.path === p || route.path.startsWith(`${p}/`))
  const hit = allGroups.value.flatMap((g) => g.items).filter((i) => match(i.path)).sort((a, b) => b.path.length - a.path.length)[0]
  // A page opened from inside Settings (e.g. /license) lights up Settings.
  return hit?.menuHidden ? (hit.menuParent ?? '/settings') : hit?.path
})
</script>

<template>
  <Sidebar collapsible="icon" data-tour="sidebar" :aria-label="t('shell.mainNav')">
    <SidebarHeader class="h-14 justify-center px-3 group-data-[collapsible=icon]:px-2">
      <RouterLink to="/" class="flex items-center rounded-xl px-1.5 py-1.5 group-data-[collapsible=icon]:p-0 [&_.text-foreground]:text-sidebar-foreground" :aria-label="t('shell.home')">
        <ServiceMark v-if="state === 'collapsed' && !peek && !isMobile" class="size-8" />
        <ServiceLogo v-else size="sm" />
      </RouterLink>
    </SidebarHeader>
    <SidebarContent class="gap-0 pb-4">
      <SidebarGroup v-for="g in groups" :key="g.id" class="py-1.5" :style="{ '--g': TONE[g.id] ?? TONE.modules }">
        <SidebarGroupLabel class="gap-2 text-[11.5px] font-semibold text-sidebar-foreground/60">
          <span class="size-1.5 rounded-[2px] bg-[var(--g)]" aria-hidden="true" />
          {{ t(`navGroup.${g.id}`) }}
        </SidebarGroupLabel>
        <SidebarMenu class="gap-0.5">
          <SidebarMenuItem v-for="item in g.items" :key="item.path">
            <SidebarMenuButton
              as-child
              :is-active="activePath === item.path"
              :tooltip="t(navLabelKey(item.name, auth.role))"
              class="h-9 gap-2.5 rounded-lg px-2.5 font-medium text-sidebar-foreground/85 hover:bg-sidebar-accent hover:text-sidebar-accent-foreground data-[active=true]:bg-[color-mix(in_oklab,var(--g)_13%,transparent)] data-[active=true]:font-semibold data-[active=true]:text-[var(--g)] data-[active=true]:hover:bg-[color-mix(in_oklab,var(--g)_18%,transparent)] data-[active=true]:hover:text-[var(--g)]"
            >
              <RouterLink
                :to="item.path"
                :data-tour="item.tour"
                :aria-current="activePath === item.path ? 'page' : undefined"
                @click="isMobile && setOpenMobile(false)"
              >
                <component :is="item.icon" class="size-[18px] shrink-0 text-[var(--g)]" aria-hidden="true" />
                <span class="flex-1 truncate">{{ t(navLabelKey(item.name, auth.role)) }}</span>
                <span v-if="unread(item.path)" class="size-2 shrink-0 rounded-full bg-destructive group-data-[collapsible=icon]:absolute group-data-[collapsible=icon]:top-1 group-data-[collapsible=icon]:right-1" role="status" :aria-label="t('pricing.news')" :title="t('pricing.news')" />
                <template v-if="badge(item.path).on">
                  <span
                    v-if="badge(item.path).bad"
                    class="rounded-full bg-[#5a1f1a] px-1.5 text-[11px] leading-[18px] font-semibold text-[#ffb4a8] group-data-[collapsible=icon]:hidden"
                    :title="t('live.offline')"
                  >{{ badge(item.path).bad }}</span>
                  <span class="flex items-center gap-1 font-mono text-[11px] text-[#7fd1a8] tabular-nums group-data-[collapsible=icon]:hidden">
                    <span class="size-1.5 rounded-full bg-[#7fd1a8]" aria-hidden="true" />{{ badge(item.path).on }}
                  </span>
                </template>
              </RouterLink>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarGroup>
    </SidebarContent>
    <SidebarRail />
  </Sidebar>
</template>
