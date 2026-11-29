<script setup lang="ts">
import { Ellipsis, Plus } from '@lucide/vue'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { RouterLink, useRoute } from 'vue-router'
import { useSidebar } from '@/components/ui/sidebar'
import { resellerNav, navLabelKey } from '@/config/navigation'

/**
 * Reseller phone bar: Home, Clients, (+) New, Expiring, More.
 * "More" opens the sidebar sheet with the rest of the menu.
 */
const { t } = useI18n()
const route = useRoute()
const { setOpenMobile } = useSidebar()
const items = computed(() => resellerNav.flatMap((g) => g.items).filter((i) => i.bottomBar))
const isActive = (path: string) => (path === '/' ? route.path === '/' : route.path === path)
</script>

<template>
  <nav
    class="fixed inset-x-0 bottom-0 z-40 border-t bg-background/95 pb-[env(safe-area-inset-bottom)] backdrop-blur md:hidden"
    :aria-label="t('shell.quickNav')"
  >
    <ul class="grid h-14 grid-cols-5">
      <li v-for="item in items" :key="item.path" class="flex">
        <RouterLink
          :to="item.path"
          :data-tour="item.tour"
          :aria-current="isActive(item.path) ? 'page' : undefined"
          :class="[
            'flex flex-1 flex-col items-center justify-center gap-0.5 text-[11px] font-medium',
            item.name === 'newLine' ? 'text-primary' : isActive(item.path) ? 'text-primary' : 'text-muted-foreground',
          ]"
        >
          <span v-if="item.name === 'newLine'" class="grid size-9 place-items-center rounded-full bg-primary text-primary-foreground shadow-sm">
            <Plus class="size-5" aria-hidden="true" />
          </span>
          <component :is="item.icon" v-else class="size-5" aria-hidden="true" />
          <span :class="item.name === 'newLine' && 'sr-only'">{{ t(navLabelKey(item.name, 'reseller')) }}</span>
        </RouterLink>
      </li>
      <li class="flex">
        <button
          type="button"
          class="flex flex-1 flex-col items-center justify-center gap-0.5 text-[11px] font-medium text-muted-foreground"
          @click="setOpenMobile(true)"
        >
          <Ellipsis class="size-5" aria-hidden="true" />
          {{ t('navReseller.more') }}
        </button>
      </li>
    </ul>
  </nav>
</template>
