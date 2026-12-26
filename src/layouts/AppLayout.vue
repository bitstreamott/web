<script setup lang="ts">
import PoweredBy from '@/components/brand/PoweredBy.vue'
import { defineAsyncComponent, onMounted, onUnmounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRouter, type RouteLocationNormalized } from 'vue-router'
import AppSidebar from '@/components/app/AppSidebar.vue'
import AppTopbar from '@/components/app/AppTopbar.vue'
import CommandPalette from '@/components/app/CommandPalette.vue'
import LicenseBanner from '@/components/app/LicenseBanner.vue'
import LiveStrip from '@/components/app/LiveStrip.vue'
import MobileBottomNav from '@/components/app/MobileBottomNav.vue'
import OnboardingTour from '@/components/app/OnboardingTour.vue'
import ConfirmDialog from '@/components/common/ConfirmDialog.vue'
import ModuleActionDialog from '@/modules/ModuleActionDialog.vue'
import { playerChannel } from '@/composables/usePlayer'
import WatchersDialog from '@/components/ops/WatchersDialog.vue'
import PageSkeleton from '@/components/common/skeletons/PageSkeleton.vue'
import { SidebarInset, SidebarProvider } from '@/components/ui/sidebar'
import { liveStripOpen } from '@/composables/useLiveStrip'
import { maybeStartTour } from '@/composables/useTour'
import { useAuthStore } from '@/stores/auth'

const ChannelPlayer = defineAsyncComponent(() => import('@/components/ops/ChannelPlayer.vue'))

const { t } = useI18n()
const auth = useAuthStore()
const searchOpen = ref(false)
// "#main" would resolve against <base href> and open the home page: focus the element instead.
const mainEl = () => document.getElementById('main')

// Give the first page (and its async widgets) a moment to render tour targets.
onMounted(() => setTimeout(maybeStartTour, 1500))

// While a lazy page chunk loads, show the page's shape instead of the old page or nothing.
// A short delay keeps cached chunks (and query-only changes) from flashing it.
const router = useRouter()
const loadingTo = ref<RouteLocationNormalized | null>(null)
let timer: ReturnType<typeof setTimeout> | undefined
const done = () => {
  clearTimeout(timer)
  loadingTo.value = null
}
const off = [
  router.beforeEach((to, from) => {
    clearTimeout(timer)
    const samePage = to.matched.at(-1)?.components?.default === from.matched.at(-1)?.components?.default
    if (!samePage && to.matched[0]?.path === '/') timer = setTimeout(() => (loadingTo.value = to), 80)
  }),
  router.afterEach(done),
  router.onError(done),
]
onUnmounted(() => {
  done()
  off.forEach((f) => f())
})
</script>

<template>
  <a
    href="#main"
    class="sr-only z-[200] rounded-md bg-primary px-3 py-2 text-primary-foreground focus:not-sr-only focus:fixed focus:top-2 focus:left-2"
    @click.prevent="mainEl()?.focus()"
    >{{ t('shell.skipToContent') }}</a
  >
  <SidebarProvider>
    <AppSidebar />
    <SidebarInset class="min-w-0 bg-background" :style="{ '--sticky-top': liveStripOpen ? '6rem' : '3.5rem' }">
      <AppTopbar @search="searchOpen = true" />
      <LicenseBanner />
      <LiveStrip v-if="liveStripOpen" />
      <main
        id="main"
        tabindex="-1"
        class="mx-auto w-full max-w-[1600px] flex-1 px-4 py-6 outline-none md:px-6 lg:px-8"
      >
        <PageSkeleton v-if="loadingTo" :variant="loadingTo.meta.skeleton ?? (loadingTo.meta.parent ? 'form' : 'table')" />
        <div v-show="!loadingTo" class="contents"><RouterView /></div>
      </main>
      <footer :class="['flex justify-center border-t px-4 py-3', auth.role === 'reseller' && 'pb-24 md:pb-3']">
        <PoweredBy />
      </footer>
    </SidebarInset>
    <MobileBottomNav v-if="auth.role === 'reseller'" />
    <CommandPalette v-model:open="searchOpen" />
    <OnboardingTour />
  </SidebarProvider>
  <ConfirmDialog />
  <ModuleActionDialog />
  <WatchersDialog />
  <ChannelPlayer v-if="playerChannel" :channel="playerChannel" />
</template>
