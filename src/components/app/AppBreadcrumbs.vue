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
const { t } = useI18n()
const route = useRoute()
const auth = useAuthStore()

const crumbs = computed(() => {
  const name = route.meta.parent ?? route.meta.nav
  if (!name || name === 'dashboard') return []
  const groups = navFor(auth.role, auth.can)
  const group = groups.find((g) => g.items.some((i) => i.name === name))
  const item = group?.items.find((i) => i.name === name)
  const list: { label: string; to?: string }[] = []
  if (group) list.push({ label: t(`navGroup.${group.id}`) })
  if (item) list.push({ label: t(navLabelKey(item.name, auth.role)), to: route.meta.parent ? item.path : undefined })
  if (props.current) list.push({ label: props.current })
  return list
})
</script>

<template>
  <Breadcrumb v-if="crumbs.length">
    <BreadcrumbList>
      <template v-for="(c, i) in crumbs" :key="i">
        <BreadcrumbSeparator v-if="i > 0" />
        <BreadcrumbItem>
          <BreadcrumbLink v-if="c.to" as-child><RouterLink :to="c.to">{{ c.label }}</RouterLink></BreadcrumbLink>
          <BreadcrumbPage v-else-if="i === crumbs.length - 1">{{ c.label }}</BreadcrumbPage>
          <span v-else>{{ c.label }}</span>
        </BreadcrumbItem>
      </template>
    </BreadcrumbList>
  </Breadcrumb>
  <span v-else class="text-sm font-medium text-foreground">{{ route.meta.nav ? t(navLabelKey(route.meta.nav, auth.role)) : '' }}</span>
</template>
