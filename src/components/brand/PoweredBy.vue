<script setup lang="ts">
// Authorship of the project (AGPL). Always shown inside the panel: there is
// no prop or setting to hide it.
import { useQuery } from '@tanstack/vue-query'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { setupApi } from '@/api/setup'
import { DEMO } from '@/stores/auth'
import BrandMark from './BrandMark.vue'

const { t } = useI18n()
const status = useQuery({ queryKey: ['setup-status'], queryFn: setupApi.status, enabled: !DEMO, meta: { silent: true } })
const build = import.meta.env.VITE_APP_VERSION
const version = computed(() => status.data.value?.version || (build ? `v${build}` : ''))
</script>

<template>
  <a
    href="https://bitstreamott.com"
    target="_blank"
    rel="noopener"
    class="flex items-center gap-2 rounded-md px-2 py-1.5 text-xs text-sidebar-foreground/60 hover:text-sidebar-foreground group-data-[collapsible=icon]:justify-center group-data-[collapsible=icon]:px-0"
  >
    <BrandMark class="size-4" />
    <span class="truncate group-data-[collapsible=icon]:sr-only">{{ t('shell.poweredBy') }}</span>
    <span v-if="version" class="ms-auto tabular-nums group-data-[collapsible=icon]:hidden">{{ version }}</span>
  </a>
</template>
