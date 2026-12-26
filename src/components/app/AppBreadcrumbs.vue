<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { RouterLink, useRoute } from 'vue-router'
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from '@/components/ui/breadcrumb'
import { navFor, navLabelKey } from '@/config/navigation'
import { useAuthStore } from '@/stores/auth'

/**
 * Group > page (> detail). Built from the nav config, so new pages get breadcrumbs for free.
 * Detail pages set meta.parent to the list page name and pass their own title via the `current` prop.
 */
const props = defineProps<{ current?: string }>()
const { t, te } = useI18n()
const route = useRoute()
const auth = useAuthStore()

const crumbs = computed(() => {
  const name = route.meta.parent ?? route.meta.nav
  if (!name || name === 'dashboard') return []
  const groups = navFor(auth.role, auth.can)
  const group = groups.find((g) => g.items.some((i) => i.name === name))
  const item = group?.items.find((i) => i.name === name)
  const list: { label: string; to?: string }[] = []
  const itemLabel = item ? t(navLabelKey(item.name, auth.role)) : ''
  // A group named like its only page (Clients > Clients) shows once.
  if (group && t(`navGroup.${group.id}`) !== itemLabel) list.push({ label: t(`navGroup.${group.id}`) })
  // A page inside a module's own menu: the module comes before it.
  const parent = group?.id === 'modules' && item?.menuHidden ? group.items.find((i) => !i.menuHidden && i.path === item.menuParent) : undefined
  if (parent) list.push({ label: t(navLabelKey(parent.name, auth.role)), to: parent.path })
  if (item) list.push({ label: itemLabel, to: route.meta.parent ? item.path : undefined })
  // A page outside the menu (like the profile) names itself through nav.<route name>.
  const own = `nav.${String(route.name)}`
  const current = props.current ?? (route.meta.parent && te(own) ? t(own) : undefined)
  if (current) list.push({ label: current })
  return list
})
</script>

<template>
  <Breadcrumb v-if="crumbs.length">
    <BreadcrumbList>
      <template v-for="(c, i) in crumbs" :key="i">
        <!-- Phones have no room for three: only the page shows. -->
        <BreadcrumbSeparator v-if="i > 0" :class="crumbs.length > 2 && 'max-sm:hidden'" />
        <BreadcrumbItem :class="crumbs.length > 2 && i < crumbs.length - 1 && 'max-sm:hidden'">
          <BreadcrumbLink v-if="c.to" as-child><RouterLink :to="c.to">{{ c.label }}</RouterLink></BreadcrumbLink>
          <BreadcrumbPage v-else-if="i === crumbs.length - 1">{{ c.label }}</BreadcrumbPage>
          <span v-else>{{ c.label }}</span>
        </BreadcrumbItem>
      </template>
    </BreadcrumbList>
  </Breadcrumb>
  <span v-else class="text-sm font-medium text-foreground">{{ route.meta.nav ? t(navLabelKey(route.meta.nav, auth.role)) : '' }}</span>
</template>
