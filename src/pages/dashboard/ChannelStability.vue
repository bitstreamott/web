<script setup lang="ts">
import { ChevronRight } from '@lucide/vue'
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
  <div v-else data-testid="channel-stability">
    <p class="px-4 pt-3 text-xs text-muted-foreground">{{ t('stability.window', { hours: 6 }) }}</p>
    <div class="grid gap-2 p-3 sm:grid-cols-2 xl:grid-cols-4">
      <template v-for="k in tiles" :key="k.key">
        <!-- The clients number has its own request: when only that one fails, its tile still opens the page. -->
        <Skeleton v-if="k.n === undefined && !(k.key === 'clients' && stuck.isError.value)" class="h-14 rounded-lg" />
        <RouterLink v-else :to="k.to" class="group flex min-h-14 items-center gap-3 rounded-lg border px-4 py-2 transition-colors hover:bg-muted/50">
          <span :class="['size-2 shrink-0 rounded-full', k.n ? k.dot : 'bg-muted-foreground/40']" aria-hidden="true" />
          <span class="text-2xl leading-none font-semibold tabular">{{ k.n === undefined ? '-' : fmt.number(k.n) }}</span>
          <span class="min-w-0 flex-1 text-sm leading-snug">{{ k.label }}</span>
          <ChevronRight class="size-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
        </RouterLink>
      </template>
    </div>
  </div>
</template>
