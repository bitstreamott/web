<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import { RouterLink, useRoute } from 'vue-router'

/** Channel health and freezing clients are one screen with two tabs. The period goes along. */
const { t } = useI18n()
const route = useRoute()
const TABS = [
  { path: '/channel-health', label: 'stability.tabs.channels' },
  { path: '/client-health', label: 'stability.tabs.clients' },
] as const
</script>

<template>
  <nav class="mb-4 flex gap-1 border-b" :aria-label="t('stability.title')">
    <RouterLink
      v-for="tab in TABS"
      :key="tab.path"
      :to="{ path: tab.path, query: { hours: route.query.hours } }"
      :aria-current="route.path === tab.path ? 'page' : undefined"
      :class="[
        '-mb-px flex h-10 items-center border-b-2 px-3 text-sm font-medium whitespace-nowrap transition-colors',
        route.path === tab.path ? 'border-primary text-foreground' : 'border-transparent text-muted-foreground hover:text-foreground',
      ]"
    >
      {{ t(tab.label) }}
    </RouterLink>
  </nav>
</template>
