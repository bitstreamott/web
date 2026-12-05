<script setup lang="ts">
import { Activity, Coins, Search } from '@lucide/vue'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { RouterLink } from 'vue-router'
import { Kbd } from '@/components/ui/kbd'
import { SidebarTrigger } from '@/components/ui/sidebar'
import { useFormat } from '@/composables/useFormat'
import { liveStripOpen } from '@/composables/useLiveStrip'
import { useAuthStore } from '@/stores/auth'
import AppBreadcrumbs from './AppBreadcrumbs.vue'
import NotificationsMenu from './NotificationsMenu.vue'
import PreferenceMenus from './PreferenceMenus.vue'
import UserMenu from './UserMenu.vue'

defineEmits<{ search: [] }>()
const { t } = useI18n()
const fmt = useFormat()
const auth = useAuthStore()
const isMac = computed(() => /Mac|iPhone|iPad/.test(navigator.platform))
</script>

<template>
  <header
    class="sticky top-0 z-30 flex h-14 shrink-0 items-center gap-2 bg-background/85 px-3 backdrop-blur-md supports-[backdrop-filter]:bg-background/70 md:px-4"
  >
    <SidebarTrigger class="-ml-1 size-9" />
    <div class="mx-1 hidden h-5 w-px bg-border md:block" aria-hidden="true" />
    <div class="min-w-0 flex-1 truncate">
      <AppBreadcrumbs />
    </div>

    <button
      type="button"
      data-tour="search"
      class="hidden h-10 w-64 items-center gap-2 rounded-full border bg-card px-4 text-sm text-muted-foreground transition-colors hover:border-ring/40 hover:text-foreground md:flex lg:w-80"
      :aria-label="t('shell.search')"
      aria-keyshortcuts="Control+K Meta+K"
      @click="$emit('search')"
    >
      <Search class="size-4" aria-hidden="true" />
      <span class="flex-1 truncate text-left">{{ t('shell.searchPlaceholder') }}</span>
      <Kbd>{{ isMac ? '⌘' : 'Ctrl' }} K</Kbd>
    </button>
    <button
      type="button"
      class="grid size-9 place-items-center rounded-lg text-foreground hover:bg-muted md:hidden"
      :aria-label="t('shell.search')"
      @click="$emit('search')"
    >
      <Search class="size-4" />
    </button>

    <RouterLink
      v-if="auth.role === 'reseller'"
      to="/credits"
      data-tour="balance"
      class="flex h-10 items-center gap-1.5 rounded-full border border-primary/20 bg-highlight px-3.5 text-sm font-semibold text-highlight-foreground hover:bg-highlight/80"
      :aria-label="t('shell.creditsBalance', { count: fmt.number(auth.user?.credits ?? 0) }, auth.user?.credits ?? 0)"
    >
      <Coins class="size-4" aria-hidden="true" />
      <span class="tabular">{{ fmt.number(auth.user?.credits ?? 0) }}</span>
      <span class="hidden sm:inline">{{ t('shell.credits', auth.user?.credits ?? 0) }}</span>
    </RouterLink>

    <button
      type="button"
      :class="['grid size-10 place-items-center rounded-full border bg-card hover:bg-muted', liveStripOpen ? 'text-foreground' : 'text-muted-foreground']"
      :aria-label="liveStripOpen ? t('live.hide') : t('live.show')"
      :title="liveStripOpen ? t('live.hide') : t('live.show')"
      :aria-pressed="liveStripOpen"
      @click="liveStripOpen = !liveStripOpen"
    >
      <Activity class="size-4" aria-hidden="true" />
    </button>
    <NotificationsMenu />
    <div class="hidden items-center md:flex"><PreferenceMenus /></div>
    <UserMenu />
  </header>
</template>
