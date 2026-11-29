<script setup lang="ts">
import { keepPreviousData, useQuery } from '@tanstack/vue-query'
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { dashboardApi } from '@/api/ops'
import MetricChart from '@/components/common/MetricChart.vue'
import QueryError from '@/components/common/QueryError.vue'
import SkeletonChart from '@/components/common/skeletons/SkeletonChart.vue'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { useFormat } from '@/composables/useFormat'

/** Cluster CPU % and memory %: two series of the same unit on one axis (GET /stats/cluster). */
const { t } = useI18n()
const fmt = useFormat()
const RANGES = ['1h', '24h', '7d'] as const
const range = ref<(typeof RANGES)[number]>('1h')
const q = useQuery({
  queryKey: computed(() => ['dashboard', 'cluster', range.value]),
  queryFn: () => dashboardApi.cluster(range.value),
  refetchInterval: 60_000,
  placeholderData: keepPreviousData,
  meta: { silent: true },
})
const pts = computed(() => q.data.value?.points ?? [])
// MetricChart percent unit takes ratios.
const series = computed(() => [
  { name: t('cluster.cpu'), data: pts.value.map((p) => [new Date(p.t).getTime(), p.cpu / 100] as [number, number]) },
  { name: t('cluster.mem'), data: pts.value.map((p) => [new Date(p.t).getTime(), p.mem / 100] as [number, number]) },
])
const summary = computed(() => {
  const last = pts.value.at(-1)
  if (!last) return t('cluster.empty')
  const peak = Math.max(...pts.value.map((p) => p.cpu))
  return t('cluster.summary', {
    cpu: fmt.percent(last.cpu / 100, 0),
    mem: fmt.percent(last.mem / 100, 0),
    peak: fmt.percent(peak / 100, 0),
  })
})
</script>

<template>
  <Card class="col-span-12" data-testid="cluster-chart">
    <CardHeader class="flex flex-wrap items-start justify-between gap-3">
      <div>
        <CardTitle>{{ t('cluster.title') }}</CardTitle>
        <CardDescription>{{ t('cluster.subtitle') }}</CardDescription>
      </div>
      <div class="inline-flex rounded-lg border bg-card p-0.5" role="group" :aria-label="t('dashboard.range')">
        <button
          v-for="r in RANGES"
          :key="r"
          type="button"
          :aria-pressed="range === r"
          :class="[
            'h-9 rounded-md px-3 text-[13px] font-medium tabular transition-colors md:h-7',
            range === r
              ? 'bg-primary text-primary-foreground shadow-sm'
              : 'text-muted-foreground hover:text-foreground',
          ]"
          @click="range = r"
        >
          {{ t(`cluster.ranges.${r}`) }}
        </button>
      </div>
    </CardHeader>
    <CardContent>
      <QueryError v-if="q.isError.value && !q.data.value" compact :error="q.error.value" @retry="q.refetch()" />
      <SkeletonChart v-else-if="q.isPending.value" :height="220" />
      <p
        v-else-if="!pts.length"
        class="flex h-[220px] items-center justify-center text-center text-sm text-muted-foreground"
      >
        {{ t('cluster.empty') }}
      </p>
      <MetricChart
        v-else
        :series="series"
        kind="line"
        unit="percent"
        :height="220"
        :label="t('cluster.title')"
        :summary="summary"
      />
    </CardContent>
  </Card>
</template>
