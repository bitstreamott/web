<script setup lang="ts">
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
import { navFor, navLabelKey } from '@/config/navigation'

/** Icon tile colour per menu group: soft tint, coloured icon. Literal classes so Tailwind keeps them. */
const TILE: Record<string, string> = {
  overview: 'bg-sky-500/12 text-sky-600 dark:text-sky-400',
  content: 'bg-violet-500/12 text-violet-600 dark:text-violet-400',
  clients: 'bg-emerald-500/12 text-emerald-600 dark:text-emerald-400',
  resellers: 'bg-amber-500/14 text-amber-600 dark:text-amber-400',
  servers: 'bg-blue-500/12 text-blue-600 dark:text-blue-400',
  security: 'bg-rose-500/12 text-rose-600 dark:text-rose-400',
  tools: 'bg-orange-500/12 text-orange-600 dark:text-orange-400',
  system: 'bg-slate-500/14 text-slate-600 dark:text-slate-300',
  sales: 'bg-teal-500/12 text-teal-600 dark:text-teal-400',
  account: 'bg-indigo-500/12 text-indigo-600 dark:text-indigo-400',
  modules: 'bg-fuchsia-500/12 text-fuchsia-600 dark:text-fuchsia-400',
}
import { useAuthStore } from '@/stores/auth'

const { t } = useI18n()
const route = useRoute()
const auth = useAuthStore()
const { state, isMobile, setOpenMobile, peek } = useSidebar()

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
      <RouterLink to="/" class="flex items-center rounded-xl group-data-[collapsible=icon]:border-0 group-data-[collapsible=icon]:p-0 group-data-[collapsible=icon]:shadow-none border bg-card px-2.5 py-1.5 shadow-[0_1px_2px_rgb(0_0_0/0.04)]" :aria-label="t('shell.home')">
        <ServiceMark v-if="state === 'collapsed' && !peek && !isMobile" class="size-8" />
        <ServiceLogo v-else size="sm" />
      </RouterLink>
    </SidebarHeader>
    <SidebarContent class="gap-0 pb-4">
      <SidebarGroup v-for="g in groups" :key="g.id" class="py-1.5">
        <SidebarGroupLabel class="text-[11px] font-semibold tracking-[0.08em] text-sidebar-foreground/60 uppercase">
          {{ t(`navGroup.${g.id}`) }}
        </SidebarGroupLabel>
        <SidebarMenu class="gap-0.5">
          <SidebarMenuItem v-for="item in g.items" :key="item.path">
            <SidebarMenuButton
              as-child
              :is-active="activePath === item.path"
              :tooltip="t(navLabelKey(item.name, auth.role))"
              class="h-10 gap-2.5 rounded-lg px-1.5 font-medium text-sidebar-foreground/85 group-data-[collapsible=icon]:px-0.5 data-[active=true]:bg-sidebar-primary data-[active=true]:font-semibold data-[active=true]:text-sidebar-primary-foreground data-[active=true]:shadow-[0_6px_16px_-10px_var(--sidebar-primary)] data-[active=true]:hover:bg-sidebar-primary data-[active=true]:hover:text-sidebar-primary-foreground"
            >
              <RouterLink
                :to="item.path"
                :data-tour="item.tour"
                :aria-current="activePath === item.path ? 'page' : undefined"
                @click="isMobile && setOpenMobile(false)"
              >
                <span
                  :class="[
                    'grid size-7 shrink-0 place-items-center rounded-md transition-colors',
                    activePath === item.path ? 'bg-white/20 text-current' : (TILE[g.id] ?? TILE.modules),
                  ]"
                  aria-hidden="true"
                >
                  <component :is="item.icon" class="size-4" />
                </span>
                <span>{{ t(navLabelKey(item.name, auth.role)) }}</span>
              </RouterLink>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarGroup>
    </SidebarContent>
    <SidebarRail />
  </Sidebar>
</template>
