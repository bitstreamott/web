<script setup lang="ts">
import { watchEffect } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute } from 'vue-router'
import BootSplash, { splashOn } from '@/components/brand/BootSplash.vue'
import { Toaster } from '@/components/ui/sonner'
import { TooltipProvider } from '@/components/ui/tooltip'
import { applyTone, useBranding } from '@/composables/useBranding'
import { useTheme } from '@/composables/useTheme'
import { navLabelKey } from '@/config/navigation'
import { useAuthStore } from '@/stores/auth'

const { t } = useI18n()
const route = useRoute()
const auth = useAuthStore()
const mode = useTheme()
const { brand, name, mark } = useBranding()

watchEffect(() => {
  const b = brand.value
  // Only a real brand: a wrong answer (an HTML page) must not blank the theme colours.
  if (typeof b?.hue === 'number' && typeof b.chroma === 'number') applyTone(document.documentElement, b.hue, b.chroma)
  const icon = document.querySelector<HTMLLinkElement>('link[rel="icon"]')
  if (icon) {
    icon.type = mark.value ? '' : 'image/svg+xml'
    icon.href = mark.value || 'favicon.svg'
  }
})

watchEffect(() => {
  // Detail pages (a stream, a line) have no nav entry: title them after their list.
  const nav = route.meta.nav ?? route.meta.parent
  const page = nav ? t(navLabelKey(nav, auth.role)) : route.name === 'login' ? t('auth.login.title') : ''
  document.title = page ? `${page} · ${name.value}` : name.value
})
</script>

<template>
  <TooltipProvider :delay-duration="300">
    <RouterView />
    <BootSplash v-if="splashOn" />
    <Toaster :theme="mode === 'auto' ? 'system' : mode === 'dark' ? 'dark' : 'light'" position="top-right" rich-colors close-button />
  </TooltipProvider>
</template>
