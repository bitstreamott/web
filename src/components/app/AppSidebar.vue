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
  return hit?.menuHidden ? '/settings' : hit?.path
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
              class="h-10 gap-3 rounded-lg px-3 font-medium text-sidebar-foreground/85 group-data-[collapsible=icon]:px-2 [&>svg]:size-[18px] data-[active=true]:bg-sidebar-primary data-[active=true]:font-semibold data-[active=true]:text-sidebar-primary-foreground data-[active=true]:shadow-[0_6px_16px_-10px_var(--sidebar-primary)] data-[active=true]:hover:bg-sidebar-primary data-[active=true]:hover:text-sidebar-primary-foreground"
            >
              <RouterLink
                :to="item.path"
                :data-tour="item.tour"
                :aria-current="activePath === item.path ? 'page' : undefined"
                @click="isMobile && setOpenMobile(false)"
              >
                <component :is="item.icon" aria-hidden="true" />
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
