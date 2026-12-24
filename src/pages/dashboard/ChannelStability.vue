<script setup lang="ts">
import { useQuery } from '@tanstack/vue-query'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { RouterLink } from 'vue-router'
import { dashboardApi } from '@/api/ops'
import QueryError from '@/components/common/QueryError.vue'
import { Skeleton } from '@/components/ui/skeleton'
import { useFormat } from '@/composables/useFormat'
import { DOT, GROUPS } from '@/pages/channel-health/shared'

/** Dead channels, unstable channels, outages and freezing clients as numbers. The lists live in /channel-health and /client-health. */
const { t } = useI18n()
const fmt = useFormat()

const q = useQuery({
  queryKey: ['dashboard', 'stability', 6],
  queryFn: () => dashboardApi.stability(6),
  refetchInterval: 60_000,
  meta: { silent: true },
})
const s = computed(() => q.data.value)
const stuck = useQuery({
  queryKey: ['dashboard', 'client-health', 6],
  queryFn: () => dashboardApi.clientHealth(6),
  refetchInterval: 60_000,
  meta: { silent: true },
})
const tiles = computed(() => [
  ...GROUPS.map((k) => ({ key: k, n: s.value?.counts[k], dot: DOT[k], label: t(`stability.${k}`), to: { path: '/channel-health', query: { group: k } } })),
  { key: 'clients', n: stuck.data.value?.counts.clients, dot: 'bg-destructive', label: t('stuck.clients'), to: { path: '/client-health' } },
])
</script>

<template>
  <QueryError v-if="q.isError.value && !s" compact class="m-4" :error="q.error.value" @retry="q.refetch()" />
  <div v-else data-testid="channel-stability" class="flex flex-wrap items-center gap-x-1 px-3">
    <p class="px-2 py-1.5 font-medium text-muted-foreground">{{ t('stability.window', { hours: 6 }) }}</p>
    <template v-for="k in tiles" :key="k.key">
      <!-- The clients number has its own request: when only that one fails, its link still opens the page. -->
      <Skeleton v-if="k.n === undefined && !(k.key === 'clients' && stuck.isError.value)" class="mx-2 h-4 w-28" />
      <RouterLink v-else :to="k.to" class="flex min-h-11 items-center gap-1.5 rounded-md px-2 py-1 transition-colors hover:bg-muted/60 md:min-h-8">
        <span :class="['size-2 shrink-0 rounded-full', k.n ? k.dot : 'bg-muted-foreground/40']" aria-hidden="true" />
        <span class="font-semibold tabular">{{ k.n === undefined ? '-' : fmt.number(k.n) }}</span>
        {{ k.label }}
      </RouterLink>
    </template>
  </div>
</template>
