<script setup lang="ts">
import { useQuery } from '@tanstack/vue-query'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { setupApi } from '@/api/setup'
import { DEMO } from '@/stores/auth'
import PreferenceMenus from '@/components/app/PreferenceMenus.vue'
import AuthPanel from '@/components/auth/AuthPanel.vue'
import BrandLogo from '@/components/brand/BrandLogo.vue'

const { t } = useI18n()
// The server release (setup/status is public); the SPA build version only
// when the server is unreachable or in demo mode.
const status = useQuery({ queryKey: ['setup-status'], queryFn: setupApi.status, enabled: !DEMO, meta: { silent: true } })
const build = import.meta.env.VITE_APP_VERSION
const version = computed(() => status.data.value?.version || (build ? `v${build}` : ''))
</script>

<template>
  <div class="grid min-h-dvh bg-background md:grid-cols-[2fr_3fr] lg:grid-cols-2">
    <!-- Phones: a short band of the art. Tablet and up: the full panel, pinned while the form scrolls. -->
    <AuthPanel class="h-24 md:sticky md:top-0 md:h-dvh" />
    <div class="flex min-w-0 flex-col">
      <header class="flex items-center justify-between px-4 py-4 sm:px-8">
        <BrandLogo />
        <div class="flex items-center"><PreferenceMenus /></div>
      </header>
      <main id="main" class="flex flex-1 items-start justify-center px-4 pt-6 pb-12 sm:items-center sm:px-8 sm:pt-0">
        <RouterView />
      </main>
      <footer class="flex justify-center gap-3 px-4 pb-6 text-xs text-muted-foreground">
        <span>{{ t('auth.footer') }}</span>
        <span v-if="version" class="tabular-nums">{{ version }}</span>
      </footer>
    </div>
  </div>
</template>
