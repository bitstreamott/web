<script setup lang="ts">
import { Clock, Gauge, Users } from '@lucide/vue'
import { useQuery } from '@tanstack/vue-query'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute, useRouter } from 'vue-router'
import { opsNodesApi, statsApi, type BandwidthSeries } from '@/api/ops'
import MetricChart from '@/components/common/MetricChart.vue'
import PageHeader from '@/components/common/PageHeader.vue'
import QueryError from '@/components/common/QueryError.vue'
import StatCard from '@/components/common/StatCard.vue'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { useFormat } from '@/composables/useFormat'
import SkeletonChart from '@/components/common/skeletons/SkeletonChart.vue'
import SkeletonList from '@/components/common/skeletons/SkeletonList.vue'

/** Traffic, sessions and watch time per day (GET /stats/bandwidth), split by server or type, plus the top content (GET /stats/top). */
const { t } = useI18n()
const fmt = useFormat()
const route = useRoute()
const router = useRouter()

const RANGES = { '7d': 7, '30d': 30, '90d': 90 } as const
type Range = keyof typeof RANGES
const GROUPS = ['none', 'node', 'content_kind'] as const
type Group = (typeof GROUPS)[number]
const range = computed<Range>({
  get: () => (String(route.query.range) in RANGES ? (route.query.range as Range) : '30d'),
  set: (v) => void router.replace({ query: { ...route.query, range: v === '30d' ? undefined : v } }),
})
const group = computed<Group>({
  get: () => (GROUPS.includes(route.query.by as Group) ? (route.query.by as Group) : 'none'),
  set: (v) => void router.replace({ query: { ...route.query, by: v === 'none' ? undefined : v } }),
})
const from = computed(() => new Date(Date.now() - RANGES[range.value] * 86400_000).toISOString().slice(0, 10) + 'T00:00:00Z')

const bw = useQuery({
  queryKey: computed(() => ['stats', 'bandwidth', from.value, group.value]),
  queryFn: () => statsApi.bandwidth({ from: from.value, group_by: group.value }),
  meta: { silent: true },
})
const top = useQuery({
  queryKey: computed(() => ['stats', 'top', from.value]),
  queryFn: () => statsApi.top({ from: from.value, subject: 'content', metric: 'bytes_out', limit: 10 }),
  meta: { silent: true },
})
const nodes = useQuery({
  queryKey: ['nodes', 'all'],
  queryFn: () => opsNodesApi.list({ per_page: 200 }).then((r) => r.data),
  enabled: computed(() => group.value === 'node'),
  meta: { silent: true },
})

function seriesName(key: string) {
  if (group.value === 'node') return nodes.data.value?.find((n) => String(n.id) === key)?.name ?? `#${key}`
  if (group.value === 'content_kind') return t(`ops.conns.kinds.${key}`)
  return t('ops.bw.total')
}
type Point = BandwidthSeries[number]['points'][number]
// Every series gets every day (0 when missing), or stacked bars float.
const days = computed(() => [...new Set((bw.data.value ?? []).flatMap((s) => s.points.map((p) => p.day)))].sort())
const toChart = (f: (p: Point) => number | undefined) =>
  (bw.data.value ?? []).map((s) => {
    const by = new Map(s.points.map((p) => [p.day, f(p) ?? 0]))
    return { name: seriesName(s.key), data: days.value.map((d): [number, number] => [new Date(`${d}T00:00:00`).getTime(), by.get(d) ?? 0]) }
  })
const traffic = computed(() => toChart((p) => p.bytes_out))
const sessions = computed(() => toChart((p) => p.sessions))
const sum = (f: (p: Point) => number | undefined) => (bw.data.value ?? []).reduce((a, s) => a + s.points.reduce((b, p) => b + (f(p) ?? 0), 0), 0)
const totals = computed(() => ({ bytes: sum((p) => p.bytes_out), sessions: sum((p) => p.sessions), seconds: sum((p) => p.watch_seconds) }))
const stacked = computed(() => group.value !== 'none')
const empty = computed(() => !bw.data.value?.some((s) => s.points.length))
const topMax = computed(() => Math.max(1, ...(top.data.value ?? []).map((x) => x.value ?? 0)))
</script>

<template>
  <PageHeader :title="t('nav.bandwidth')" :description="t('ops.bw.subtitle')">
    <template #actions>
      <Select v-model="range">
        <SelectTrigger class="h-10 w-40 md:h-8" :aria-label="t('ops.bw.range')"><SelectValue /></SelectTrigger>
        <SelectContent>
          <SelectItem v-for="r in Object.keys(RANGES)" :key="r" :value="r">{{ t(`ops.bw.ranges.${r}`) }}</SelectItem>
        </SelectContent>
      </Select>
      <Select v-model="group">
        <SelectTrigger class="h-10 w-44 md:h-8" :aria-label="t('ops.bw.groupBy')"><SelectValue /></SelectTrigger>
        <SelectContent>
          <SelectItem v-for="g in GROUPS" :key="g" :value="g">{{ t(`ops.bw.groups.${g}`) }}</SelectItem>
        </SelectContent>
      </Select>
    </template>
  </PageHeader>

  <QueryError v-if="bw.isError.value && !bw.data.value" :error="bw.error.value" @retry="bw.refetch()" />
  <div v-else class="flex flex-col gap-4">
    <div class="grid gap-3 sm:grid-cols-3">
      <StatCard :icon="Gauge" :label="t('ops.bw.traffic')" :value="fmt.bytes(totals.bytes)" :loading="bw.isPending.value" />
      <StatCard :icon="Users" :label="t('ops.bw.sessions')" :value="fmt.number(totals.sessions)" :loading="bw.isPending.value" />
      <StatCard :icon="Clock" :label="t('ops.bw.watchTime')" :value="fmt.duration(totals.seconds)" :loading="bw.isPending.value" />
    </div>
    <div class="grid gap-4 lg:grid-cols-2">
      <Card>
        <CardHeader>
          <CardTitle>{{ t('ops.bw.traffic') }}</CardTitle>
          <CardDescription>{{ t('ops.bw.perDay') }}</CardDescription>
        </CardHeader>
        <CardContent>
          <SkeletonChart v-if="bw.isPending.value" :height="260" />
          <p v-else-if="empty" class="py-16 text-center text-sm text-muted-foreground">{{ t('ops.bw.noData') }} {{ t('ops.dash.dailyNote') }}</p>
          <MetricChart v-else :series="traffic" kind="bar" :stacked="stacked" unit="bytes" :height="260" :label="t('ops.bw.traffic')" :summary="t('ops.bw.trafficSummary', { value: fmt.bytes(totals.bytes) })" />
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>{{ t('ops.bw.sessions') }}</CardTitle>
          <CardDescription>{{ t('ops.bw.perDay') }}</CardDescription>
        </CardHeader>
        <CardContent>
          <SkeletonChart v-if="bw.isPending.value" :height="260" />
          <p v-else-if="empty" class="py-16 text-center text-sm text-muted-foreground">{{ t('ops.bw.noData') }} {{ t('ops.dash.dailyNote') }}</p>
          <MetricChart v-else :series="sessions" kind="bar" :stacked="stacked" :height="260" :label="t('ops.bw.sessions')" :summary="t('ops.bw.sessionsSummary', { value: fmt.number(totals.sessions) })" />
        </CardContent>
      </Card>
    </div>
    <Card>
      <CardHeader>
        <CardTitle>{{ t('ops.bw.top') }}</CardTitle>
        <CardDescription>{{ t('ops.bw.topHint') }}</CardDescription>
      </CardHeader>
      <CardContent>
        <SkeletonList v-if="top.isPending.value" dense :rows="5" />
        <p v-else-if="!top.data.value?.length" class="text-sm text-muted-foreground">{{ t('ops.bw.noData') }}</p>
        <ol v-else class="flex flex-col gap-2">
          <li v-for="x in top.data.value" :key="x.key" class="grid grid-cols-[1fr_auto] items-center gap-x-3 gap-y-1 text-sm">
            <span class="min-w-0 truncate">{{ x.label || `#${x.key}` }}</span>
            <span class="tabular text-muted-foreground">{{ fmt.bytes(x.value ?? 0) }}</span>
            <span class="col-span-2 h-1.5 rounded-full bg-muted" aria-hidden="true">
              <span class="block h-full rounded-full bg-primary" :style="{ width: `${((x.value ?? 0) / topMax) * 100}%` }" />
            </span>
          </li>
        </ol>
      </CardContent>
    </Card>
  </div>
</template>
