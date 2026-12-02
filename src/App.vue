<script setup lang="ts">
import { watchEffect } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute } from 'vue-router'
import BootSplash, { splashOn } from '@/components/brand/BootSplash.vue'
import { Toaster } from '@/components/ui/sonner'
import { TooltipProvider } from '@/components/ui/tooltip'
import { useTheme } from '@/composables/useTheme'
import { navLabelKey } from '@/config/navigation'
import { useAuthStore } from '@/stores/auth'

const { t } = useI18n()
const route = useRoute()
const auth = useAuthStore()
const mode = useTheme()

watchEffect(() => {
  // Detail pages (a stream, a line) have no nav entry: title them after their list.
  const nav = route.meta.nav ?? route.meta.parent
  const page = nav ? t(navLabelKey(nav, auth.role)) : route.name === 'login' ? t('auth.login.title') : ''
  document.title = page ? `${page} · Bitstream` : 'Bitstream'
})
</script>

<template>
  <TooltipProvider :delay-duration="300">
    <RouterView />
    <BootSplash v-if="splashOn" />
    <Toaster :theme="mode === 'auto' ? 'system' : mode === 'dark' ? 'dark' : 'light'" position="top-right" rich-colors close-button />
  </TooltipProvider>
</template>
