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

/** Dead channels, unstable channels and outages as three numbers. The lists live in /channel-health. */
const { t } = useI18n()
const fmt = useFormat()

const q = useQuery({
  queryKey: ['dashboard', 'stability', 6],
  queryFn: () => dashboardApi.stability(6),
  refetchInterval: 60_000,
  meta: { silent: true },
})
const s = computed(() => q.data.value)
</script>

<template>
  <QueryError v-if="q.isError.value && !s" compact class="m-4" :error="q.error.value" @retry="q.refetch()" />
  <div v-else data-testid="channel-stability">
    <p class="px-4 pt-3 text-xs text-muted-foreground">{{ t('nav.channelHealth') }}, {{ t('stability.window', { hours: 6 }).toLowerCase() }}</p>
    <div class="grid gap-2 p-3 sm:grid-cols-3">
      <template v-for="k in GROUPS" :key="k">
        <Skeleton v-if="!s" class="h-14 rounded-lg" />
        <RouterLink
          v-else
          :to="{ path: '/channel-health', query: { group: k } }"
          class="group flex min-h-14 items-center gap-3 rounded-lg border px-4 py-2 transition-colors hover:bg-muted/50"
        >
          <span :class="['size-2 shrink-0 rounded-full', s.counts[k] ? DOT[k] : 'bg-muted-foreground/40']" aria-hidden="true" />
          <span class="text-2xl leading-none font-semibold tabular">{{ fmt.number(s.counts[k]) }}</span>
          <span class="min-w-0 flex-1 text-sm leading-snug">{{ t(`stability.${k}`) }}</span>
          <ChevronRight class="size-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
        </RouterLink>
      </template>
    </div>
  </div>
</template>
