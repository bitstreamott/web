<script setup lang="ts">
import { Activity, CalendarClock, ChevronRight, CircleCheck, Gauge, RefreshCw, Server, Tv, Users } from '@lucide/vue'
import { useQuery } from '@tanstack/vue-query'
import { useIntervalFn } from '@vueuse/core'
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { RouterLink, useRoute, useRouter } from 'vue-router'
import { dashboardApi } from '@/api/ops'
import type { TimePoint } from '@/api/types'
import Meter from '@/components/common/Meter.vue'
import MetricChart from '@/components/common/MetricChart.vue'
import PageHeader from '@/components/common/PageHeader.vue'
import QueryError from '@/components/common/QueryError.vue'
import StatCard from '@/components/common/StatCard.vue'
import StatusBadge from '@/components/common/StatusBadge.vue'
import WorldMap from '@/components/common/WorldMap.vue'
import CountryFlag from '@/components/common/CountryFlag.vue'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'
import { useFormat } from '@/composables/useFormat'
import { lineStatus } from '@/lib/ops'
import { modText, moduleSlot } from '@/modules/sdk'
import ModuleView from '@/modules/ModuleView.vue'
import { nodeStatus } from '@/pages/nodes/nodeStatus'
import { sev, useAttention } from './attention'
import SkeletonChart from '@/components/common/skeletons/SkeletonChart.vue'
import SkeletonMap from '@/components/common/skeletons/SkeletonMap.vue'
import ChannelStability from './ChannelStability.vue'
import ClusterChart from './ClusterChart.vue'
import MachineTiles from './MachineTiles.vue'
import ServiceStatus from './ServiceStatus.vue'

const { t } = useI18n()
const fmt = useFormat()
const router = useRouter()
const route = useRoute()

// Refetch every 15s. vue-query pauses the interval while the tab is hidden.
const summary = useQuery({
  queryKey: ['dashboard'],
  queryFn: () => dashboardApi.summary(),
  refetchInterval: 15_000,
  meta: { silent: true },
})
const geo = useQuery({
  queryKey: ['dashboard', 'geo'],
  queryFn: () => dashboardApi.geo(),
  refetchInterval: 30_000,
  meta: { silent: true },
})

const d = computed(() => summary.data.value)
const totals = computed(() => d.value?.totals ?? {})

const now = ref(Date.now())
useIntervalFn(() => (now.value = Date.now()), 1000)
const freshness = computed(() =>
  summary.dataUpdatedAt.value ? fmt.relative(summary.dataUpdatedAt.value, now.value) : '',
)
const stale = computed(() => summary.isError.value && Boolean(d.value))

function refresh() {
  void summary.refetch()
  void geo.refetch()
}

// Attention: only what is broken. Shared with the Alerts page.
const attention = useAttention(d)

// Series
const toSeries = (p: TimePoint[] | undefined, scale = 1): [number, number][] =>
  (p ?? []).map((x) => [new Date(x.t).getTime(), x.v * scale])

// Chart range in the URL (?range=7d). 24 hours comes with the dashboard, longer ranges are daily usage buckets.
const RANGES = ['24h', '7d', '30d'] as const
type Range = (typeof RANGES)[number]
const range = computed<Range>({
  get: () => (RANGES.includes(route.query.range as Range) ? (route.query.range as Range) : '24h'),
  set: (v) => void router.replace({ query: { ...route.query, range: v === '24h' ? undefined : v } }),
})
const daily = computed(() => range.value !== '24h')
const usage = useQuery({
  queryKey: computed(() => ['dashboard', 'usage', range.value]),
  queryFn: () => dashboardApi.usage(new Date(Date.now() - (range.value === '7d' ? 7 : 30) * 86400_000).toISOString()),
  enabled: daily,
  meta: { silent: true },
})
const usagePoints = computed(
  () => usage.data.value?.series.find((s) => s.key === 'total')?.points ?? usage.data.value?.series[0]?.points ?? [],
)
const fromDays = (f: (p: (typeof usagePoints.value)[number]) => number | undefined): [number, number][] =>
  usagePoints.value.map((p) => [new Date(`${p.day}T00:00:00`).getTime(), f(p) ?? 0])
const chartsLoading = computed(() => (daily.value ? usage.isPending.value : summary.isPending.value))
const connSeries = computed(() =>
  daily.value
    ? [{ name: t('dashboard.charts.sessions'), data: fromDays((p) => p.sessions) }]
    : [{ name: t('dashboard.charts.connections'), data: toSeries(d.value?.connections_24h) }],
)
const bwSeries = computed(() =>
  daily.value
    ? [{ name: t('dashboard.charts.traffic'), data: fromDays((p) => p.bytes_out) }]
    : [{ name: t('dashboard.charts.bandwidth'), data: toSeries(d.value?.bandwidth_24h, 1e6) }],
)
function peakText(data: [number, number][], key: string, f: (v: number) => string) {
  // Seeded with the first point: a [0, 0] seed printed 1969 when every value was 0.
  const best = data.reduce<[number, number]>((a, b) => (b[1] > a[1] ? b : a), data[0] ?? [0, 0])
  return data.length ? t(key, { value: f(best[1]), time: fmt.dateTime(best[0]) }) : t('ops.dash.noData')
}
const connSummary = computed(() =>
  peakText(
    connSeries.value[0]?.data ?? [],
    daily.value ? 'dashboard.charts.sessionsSummary' : 'dashboard.charts.connectionsSummary',
    fmt.number,
  ),
)
const bwSummary = computed(() =>
  daily.value
    ? peakText(bwSeries.value[0]?.data ?? [], 'dashboard.charts.trafficSummary', fmt.bytes)
    : peakText(bwSeries.value[0]?.data ?? [], 'dashboard.charts.bandwidthSummary', fmt.bitrate),
)

/** Last ~2 hours as a sparkline, and the change vs 24h ago. */
const spark = (p?: TimePoint[]) => (p ?? []).filter((_, i, a) => i % 6 === 0 || i === a.length - 1).map((x) => x.v)
function delta(p?: TimePoint[]) {
  const first = p?.[0]?.v
  const last = p?.at(-1)?.v
  return first && last !== undefined ? last / first - 1 : undefined
}

// Geo
const countries = computed(() => {
  const src = geo.data.value?.countries.length ? geo.data.value.countries : (d.value?.countries ?? [])
  // Viewers without a known country come as "" and are listed as such, so the
  // total matches the connections of the "Clients online" card (persona-owner bug 11).
  return src.map((c) => ({ code: c.country_code ?? '', value: c.connections ?? 0 })).sort((a, b) => b.value - a.value)
})
const totalViewers = computed(() => countries.value.reduce((a, c) => a + c.value, 0))
const mapped = computed(() => countries.value.filter((c) => c.code))

// One 12 column grid for every row (same tracks, same 16px gaps, same edges). Cards stretch to the row height.
const KPI = 'col-span-6 xl:col-span-4 min-[112.5rem]:col-span-2'
const HALF = 'col-span-12 xl:col-span-6'
const TILE = 'col-span-12 sm:col-span-6 xl:col-span-4 min-[112.5rem]:col-span-3'
const ROW = 'col-span-12 grid grid-cols-12 gap-4'
</script>

<template>
  <PageHeader :title="t('dashboard.title')">
    <template #meta>
      <p class="mt-1 flex items-center gap-1.5 text-sm text-muted-foreground">
        <span class="relative flex size-2" aria-hidden="true">
          <span
            v-if="!stale"
            class="absolute inline-flex size-full animate-ping rounded-full bg-success opacity-60 motion-reduce:hidden"
          />
          <span :class="['relative inline-flex size-2 rounded-full', stale ? 'bg-warning' : 'bg-success']" />
        </span>
        <span v-if="stale">{{ t('ops.dash.stale', { time: freshness }) }}</span>
        <span v-else-if="freshness">{{ t('dashboard.updated', { time: freshness }) }}</span>
      </p>
    </template>
    <template #actions>
      <Button
        variant="outline"
        class="h-10 md:h-8"
        :aria-label="t('dashboard.refresh')"
        :disabled="summary.isFetching.value"
        @click="refresh"
      >
        <RefreshCw :class="summary.isFetching.value && 'animate-spin motion-reduce:animate-none'" />
        <span class="hidden sm:inline">{{ t('dashboard.refresh') }}</span>
      </Button>
    </template>
  </PageHeader>

  <div class="grid grid-cols-12 gap-4">
    <ServiceStatus :now="now" />

    <QueryError v-if="summary.isError.value && !d" :error="summary.error.value" class="col-span-12" @retry="refresh" />

    <!-- Row 1: what needs attention -->
    <section v-if="d" data-tour="attention" :aria-label="t('dashboard.attention.title')" class="col-span-12">
      <div
        v-if="!attention.length"
        class="flex items-center gap-2 rounded-xl border border-success/25 bg-success/8 px-4 py-3 text-sm font-medium text-success"
      >
        <CircleCheck class="size-4" aria-hidden="true" /> {{ t('dashboard.attention.allGood') }}
      </div>
      <div v-else class="rounded-xl border bg-card">
        <div class="flex items-center justify-between gap-2 border-b px-4 py-2.5">
          <h2 class="text-sm font-semibold">{{ t('dashboard.attention.title') }}</h2>
          <span class="text-xs text-muted-foreground">{{
            t('dashboard.attention.count', { count: attention.length }, attention.length)
          }}</span>
        </div>
        <ul class="grid divide-y sm:grid-cols-2 sm:divide-y-0 lg:grid-cols-3">
          <li v-for="a in attention" :key="a.key" class="sm:border-b">
            <component
              :is="a.to ? RouterLink : 'div'"
              :to="a.to"
              class="group flex h-full min-h-11 items-center gap-3 px-4 py-3 transition-colors hover:bg-muted/50"
            >
              <component
                :is="sev[a.severity].icon"
                :class="['size-4 shrink-0', sev[a.severity].cls]"
                aria-hidden="true"
              />
              <span class="min-w-0 flex-1 text-sm leading-snug">{{ a.text }}</span>
              <ChevronRight
                v-if="a.to"
                class="size-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5"
                aria-hidden="true"
              />
            </component>
          </li>
        </ul>
      </div>
    </section>
    <Skeleton v-else-if="summary.isPending.value" class="col-span-12 h-12 w-full rounded-xl" />
    <ChannelStability />

    <!-- Row 2: KPIs -->
    <section v-if="!summary.isError.value || d" :aria-label="t('dashboard.kpis')" :class="ROW">
      <StatCard
        :class="KPI"
        :label="t('dashboard.kpi.online')"
        :value="fmt.number(totals.online_lines ?? 0)"
        :loading="summary.isPending.value"
        :hint="t('dashboard.kpi.connections', { count: fmt.number(totals.connections ?? 0) }, totals.connections ?? 0)"
        :icon="Activity"
        :spark="spark(d?.connections_24h)"
        to="/connections"
      />
      <StatCard
        :class="KPI"
        :label="t('dashboard.kpi.streams')"
        :value="
          t('dashboard.kpi.streamsValue', {
            active: fmt.number(totals.streams_running ?? 0),
            total: fmt.number(totals.streams ?? 0),
          })
        "
        :loading="summary.isPending.value"
        :hint="
          totals.streams_error
            ? t('ops.dash.withErrors', { count: totals.streams_error }, totals.streams_error)
            : undefined
        "
        :icon="Tv"
        to="/streams"
      />
      <StatCard
        :class="KPI"
        :label="t('dashboard.kpi.bandwidth')"
        :value="fmt.bitrate((d?.bandwidth_now?.tx_mbps ?? 0) * 1e6)"
        :loading="summary.isPending.value"
        :delta="delta(d?.bandwidth_24h)"
        :hint="t('ops.dash.vs24h')"
        :icon="Gauge"
        :spark="spark(d?.bandwidth_24h)"
        highlight
      />
      <StatCard
        :class="KPI"
        :label="t('ops.dash.nodesOnline')"
        :value="
          t('dashboard.kpi.streamsValue', {
            active: fmt.number(totals.nodes_online ?? 0),
            total: fmt.number(totals.nodes_total ?? 0),
          })
        "
        :loading="summary.isPending.value"
        :icon="Server"
        to="/nodes"
      />
      <StatCard
        :class="KPI"
        :label="t('dashboard.kpi.expiring')"
        :value="fmt.number(totals.lines_expiring_7d ?? 0)"
        :loading="summary.isPending.value"
        :icon="CalendarClock"
        to="/lines?status=expiring"
      />
      <StatCard
        :class="KPI"
        :label="t('ops.dash.activeLines')"
        :value="fmt.number(totals.lines_active ?? 0)"
        :loading="summary.isPending.value"
        :hint="t('ops.dash.onTrial', { count: fmt.number(totals.lines_trial ?? 0) })"
        :icon="Users"
        to="/lines"
      />
    </section>

    <template v-if="!summary.isError.value || d">
      <!-- Row 3: charts -->
      <div class="col-span-12 flex justify-end">
        <div class="inline-flex rounded-lg border bg-card p-0.5" role="group" :aria-label="t('dashboard.range')">
          <button
            v-for="r in RANGES"
            :key="r"
            type="button"
            :aria-pressed="range === r"
            :class="[
              'h-9 rounded-md px-3 text-[13px] font-medium transition-colors md:h-7',
              range === r
                ? 'bg-primary text-primary-foreground shadow-sm'
                : 'text-muted-foreground hover:text-foreground',
            ]"
            @click="range = r"
          >
            {{ t(`ops.dash.ranges.${r}`) }}
          </button>
        </div>
      </div>
      <section :class="ROW">
        <Card :class="HALF">
          <CardHeader>
            <CardTitle>{{ daily ? t('dashboard.charts.sessions') : t('dashboard.charts.connections') }}</CardTitle>
            <CardDescription>{{ t(`ops.dash.last.${range}`) }}</CardDescription>
          </CardHeader>
          <CardContent>
            <SkeletonChart v-if="chartsLoading" :height="240" />
            <MetricChart
              v-else
              :series="connSeries"
              :kind="daily ? 'bar' : 'area'"
              :height="240"
              :label="connSeries[0]?.name ?? ''"
              :summary="connSummary"
            />
          </CardContent>
        </Card>
        <Card :class="HALF">
          <CardHeader>
            <CardTitle>{{ daily ? t('dashboard.charts.traffic') : t('dashboard.charts.bandwidth') }}</CardTitle>
            <CardDescription
              >{{ t(`ops.dash.last.${range}`)
              }}<template v-if="daily"> · {{ t('ops.dash.dailyNote') }}</template></CardDescription
            >
          </CardHeader>
          <CardContent>
            <SkeletonChart v-if="chartsLoading" :height="240" />
            <MetricChart
              v-else
              :series="bwSeries"
              :kind="daily ? 'bar' : 'line'"
              :unit="daily ? 'bytes' : 'bitrate'"
              :height="240"
              :label="bwSeries[0]?.name ?? ''"
              :summary="bwSummary"
            />
          </CardContent>
        </Card>
      </section>

      <!-- Cluster CPU and memory, then one tile per machine (admin only). -->
      <ClusterChart />
      <MachineTiles :tile-class="TILE" />

      <!-- Row 4: map + nodes -->
      <section :class="ROW">
        <Card :class="HALF">
          <CardHeader>
            <CardTitle>{{ t('dashboard.map.title') }}</CardTitle>
            <CardDescription>{{
              t('dashboard.map.subtitle', { count: fmt.number(totalViewers) }, totalViewers)
            }}</CardDescription>
          </CardHeader>
          <CardContent>
            <QueryError
              v-if="geo.isError.value && !countries.length"
              compact
              :error="geo.error.value"
              @retry="geo.refetch()"
            />
            <SkeletonMap v-else-if="geo.isPending.value && !countries.length" :height="240" />
            <p v-else-if="!countries.length" class="py-10 text-center text-sm text-muted-foreground">
              {{ t('ops.conns.empty') }}
            </p>
            <div v-else class="grid items-center gap-4 md:grid-cols-[1fr_200px]">
              <WorldMap
                :data="mapped"
                :label="t('dashboard.map.title')"
                class="hidden sm:block"
                :height="240"
                @select="(c) => router.push({ path: '/connections', query: { country_code: c } })"
              />
              <ol class="flex flex-col gap-1" :aria-label="t('dashboard.map.top')">
                <li v-for="c in countries.slice(0, 8)" :key="c.code">
                  <RouterLink
                    :to="c.code ? { path: '/connections', query: { country_code: c.code } } : '/connections'"
                    class="flex min-h-10 items-center gap-2 rounded-md px-2 py-1.5 text-sm hover:bg-muted/60"
                  >
                    <CountryFlag v-if="c.code" :code="c.code" decorative /><span
                      v-else
                      class="size-4 shrink-0"
                      aria-hidden="true"
                    />
                    <span class="min-w-0 flex-1 truncate">{{
                      c.code ? fmt.country(c.code) : t('dashboard.map.unknown')
                    }}</span>
                    <span class="font-medium tabular">{{ fmt.number(c.value) }}</span>
                    <span class="w-10 text-right text-xs text-muted-foreground tabular">{{
                      fmt.percent(c.value / (totalViewers || 1), 0)
                    }}</span>
                  </RouterLink>
                </li>
              </ol>
            </div>
          </CardContent>
        </Card>

        <Card :class="HALF">
          <CardHeader>
            <CardTitle>{{ t('dashboard.nodes.title') }}</CardTitle>
            <CardDescription>{{
              t('dashboard.nodes.subtitle', { count: d?.nodes?.length ?? 0 }, d?.nodes?.length ?? 0)
            }}</CardDescription>
          </CardHeader>
          <CardContent class="px-0">
            <div v-if="summary.isPending.value" class="space-y-3 px-4">
              <Skeleton v-for="i in 4" :key="i" class="h-8 w-full" />
            </div>
            <p v-else-if="!d?.nodes?.length" class="px-4 py-8 text-center text-sm text-muted-foreground">
              {{ t('ops.nodes.empty') }}
              <RouterLink to="/nodes" class="font-medium text-primary underline-offset-4 hover:underline">{{
                t('ops.nodes.add')
              }}</RouterLink>
            </p>
            <template v-else>
              <table class="hidden w-full text-sm sm:table">
                <caption class="sr-only">
                  {{
                    t('dashboard.nodes.title')
                  }}
                </caption>
                <thead>
                  <tr class="border-b text-xs text-muted-foreground">
                    <th scope="col" class="px-4 pb-2 text-left font-medium">{{ t('dashboard.nodes.name') }}</th>
                    <th scope="col" class="px-2 pb-2 text-left font-medium">{{ t('dashboard.nodes.cpu') }}</th>
                    <th scope="col" class="px-2 pb-2 text-left font-medium">{{ t('dashboard.nodes.ram') }}</th>
                    <th scope="col" class="px-2 pb-2 text-right font-medium">{{ t('dashboard.nodes.out') }}</th>
                    <th scope="col" class="px-4 pb-2 text-right font-medium">{{ t('dashboard.nodes.clients') }}</th>
                  </tr>
                </thead>
                <tbody>
                  <tr v-for="n in d.nodes" :key="n.id" class="border-b last:border-0">
                    <td class="px-4 py-2.5">
                      <RouterLink :to="`/nodes/${n.id}`" class="flex flex-col gap-1 rounded hover:underline">
                        <span class="font-medium">{{ n.name }}</span>
                        <StatusBadge :status="nodeStatus(n.status)" size="sm" />
                      </RouterLink>
                    </td>
                    <td class="px-2">
                      <Meter
                        v-if="n.status === 'online'"
                        :value="(n.cpu_pct ?? 0) / 100"
                        :label="t('dashboard.nodes.cpuOf', { name: n.name })"
                      /><span v-else class="text-muted-foreground">-</span>
                    </td>
                    <td class="px-2">
                      <Meter
                        v-if="n.status === 'online'"
                        :value="(n.mem_pct ?? 0) / 100"
                        :label="t('dashboard.nodes.ramOf', { name: n.name })"
                      /><span v-else class="text-muted-foreground">-</span>
                    </td>
                    <td class="px-2 text-right tabular">{{ fmt.bitrate((n.tx_mbps ?? 0) * 1e6) }}</td>
                    <td class="px-4 text-right tabular">{{ fmt.number(n.clients ?? 0) }}</td>
                  </tr>
                </tbody>
              </table>
              <ul class="flex flex-col divide-y sm:hidden">
                <li v-for="n in d.nodes" :key="n.id">
                  <RouterLink :to="`/nodes/${n.id}`" class="flex min-h-11 items-center justify-between gap-3 px-4 py-3">
                    <div class="min-w-0">
                      <p class="font-medium">{{ n.name }}</p>
                      <p class="text-xs text-muted-foreground tabular">
                        {{ t('dashboard.nodes.cpu') }} {{ fmt.percent((n.cpu_pct ?? 0) / 100, 0) }} ·
                        {{ fmt.bitrate((n.tx_mbps ?? 0) * 1e6) }} ·
                        {{ t('dashboard.nodes.clientsCount', { count: fmt.number(n.clients ?? 0) }, n.clients ?? 0) }}
                      </p>
                    </div>
                    <StatusBadge :status="nodeStatus(n.status)" size="sm" />
                  </RouterLink>
                </li>
              </ul>
            </template>
          </CardContent>
        </Card>
      </section>

      <!-- Row 5: top streams + expiring lines -->
      <section :class="ROW">
        <Card :class="HALF">
          <CardHeader>
            <CardTitle>{{ t('dashboard.topStreams.title') }}</CardTitle>
            <CardDescription>{{ t('dashboard.topStreams.subtitle') }}</CardDescription>
          </CardHeader>
          <CardContent class="px-0">
            <div v-if="summary.isPending.value" class="space-y-3 px-4">
              <Skeleton v-for="i in 5" :key="i" class="h-6 w-full" />
            </div>
            <p v-else-if="!d?.top_streams?.length" class="px-4 py-8 text-center text-sm text-muted-foreground">
              {{ t('ops.conns.empty') }}
            </p>
            <ol v-else class="flex flex-col">
              <li
                v-for="(s, i) in d.top_streams"
                :key="s.stream_id"
                class="flex items-center gap-3 border-b px-4 py-2.5 last:border-0"
              >
                <span class="w-5 text-right text-xs text-muted-foreground tabular">{{ i + 1 }}</span>
                <RouterLink
                  :to="`/streams/${s.stream_id}`"
                  class="min-w-0 flex-1 truncate text-sm font-medium hover:underline"
                  >{{ s.name }}</RouterLink
                >
                <span class="text-sm font-medium tabular">{{
                  t('ops.dash.viewers', { count: fmt.number(s.clients ?? 0) }, s.clients ?? 0)
                }}</span>
              </li>
            </ol>
          </CardContent>
        </Card>

        <Card :class="HALF">
          <CardHeader>
            <CardTitle>{{ t('ops.dash.expiringTitle') }}</CardTitle>
            <CardDescription>{{ t('ops.dash.expiringSubtitle') }}</CardDescription>
          </CardHeader>
          <CardContent class="px-0">
            <div v-if="summary.isPending.value" class="space-y-3 px-4">
              <Skeleton v-for="i in 5" :key="i" class="h-6 w-full" />
            </div>
            <p v-else-if="!d?.expiring_lines?.length" class="px-4 py-8 text-center text-sm text-muted-foreground">
              {{ t('ops.dash.noExpiring') }}
            </p>
            <ul v-else class="flex flex-col">
              <li v-for="l in d.expiring_lines" :key="l.id" class="border-b last:border-0">
                <RouterLink
                  :to="`/lines/${l.id}`"
                  class="flex min-h-11 items-center gap-3 px-4 py-2.5 hover:bg-muted/40"
                >
                  <div class="min-w-0 flex-1">
                    <p class="truncate text-sm font-medium">{{ l.username }}</p>
                    <p class="text-xs text-muted-foreground">
                      <time v-if="l.exp_date" :datetime="l.exp_date" :title="fmt.dateTime(l.exp_date)">{{
                        t('reseller.home.expires', { when: fmt.relative(l.exp_date, now) })
                      }}</time>
                      · {{ l.owner.username }}
                    </p>
                  </div>
                  <StatusBadge :status="lineStatus(l)" size="sm" />
                </RouterLink>
              </li>
            </ul>
          </CardContent>
        </Card>
      </section>

      <!-- Cards added by modules (src/modules/sdk.ts, slot dashboard). -->
      <section v-if="moduleSlot('dashboard').length" :class="ROW" :aria-label="t('modules.widgetsLabel')">
        <Card v-for="w in moduleSlot('dashboard')" :key="w.key" :class="HALF">
          <CardHeader>
            <CardTitle>{{ modText(w.module, w.def.title) }}</CardTitle>
          </CardHeader>
          <CardContent><ModuleView :component="w.def.component" /></CardContent>
        </Card>
      </section>
    </template>
  </div>
</template>
