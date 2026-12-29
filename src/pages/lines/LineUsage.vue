<script setup lang="ts">
import { Clapperboard, Clock, HardDriveDownload, Tv } from '@lucide/vue'
import { useQuery } from '@tanstack/vue-query'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { linesApi } from '@/api/ops'
import MetricChart from '@/components/common/MetricChart.vue'
import QueryError from '@/components/common/QueryError.vue'
import StatCard from '@/components/common/StatCard.vue'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'
import { useFormat } from '@/composables/useFormat'

/** How much one client uses the service: traffic, time, engagement and an estimate of the renewal. */
const props = defineProps<{ id: number }>()
const { t } = useI18n()
const fmt = useFormat()
const usage = useQuery({
  queryKey: computed(() => ['lines', 'one', props.id, 'usage']),
  queryFn: () => linesApi.usage(props.id),
  refetchInterval: 60_000,
  meta: { silent: true },
})
const u = computed(() => usage.data.value)
// Noon: the day stays the same in any timezone of the browser.
const at = (day: string) => new Date(`${day}T12:00:00`).getTime()
const traffic = computed(() => [
  { name: t('usage.live'), data: (u.value?.days ?? []).map((d): [number, number] => [at(d.day), d.live_bytes]) },
  { name: t('usage.vod'), data: (u.value?.days ?? []).map((d): [number, number] => [at(d.day), d.vod_bytes]) },
])
const hours = computed(() => [{ name: t('usage.hours'), data: (u.value?.days ?? []).map((d): [number, number] => [at(d.day), Math.round(d.online_seconds / 360) / 10]) }])
const share = (part: number) => (u.value?.all_time.total.bytes ? fmt.percent(part / u.value.all_time.total.bytes, 0) : undefined)
const tiles = computed(() => {
  const a = u.value?.all_time
  const m = u.value?.last_30_days
  if (!a || !m) return []
  const month = (bytes: number) => t('usage.month', { n: fmt.bytes(bytes) })
  return [
    { icon: HardDriveDownload, label: t('usage.total'), value: fmt.bytes(a.total.bytes), hint: month(m.total.bytes), highlight: true },
    { icon: Tv, label: t('usage.live'), value: fmt.bytes(a.live.bytes), hint: [share(a.live.bytes), month(m.live.bytes)].filter(Boolean).join(' · ') },
    { icon: Clapperboard, label: t('usage.vod'), value: fmt.bytes(a.vod.bytes), hint: [share(a.vod.bytes), month(m.vod.bytes)].filter(Boolean).join(' · ') },
    { icon: Clock, label: t('usage.online'), value: fmt.duration(u.value.engagement.online_seconds), hint: t('usage.onlineHint', { n: u.value.engagement.window_days }, u.value.engagement.window_days) },
  ]
})
const tone = { low: 'destructive', medium: 'warning', high: 'success' } as const
const bar = { low: 'bg-destructive', medium: 'bg-warning', high: 'bg-primary' } as const
const facts = computed(() => {
  const x = u.value
  if (!x) return []
  return [
    [t('usage.activeDays'), t('usage.of', { n: x.engagement.active_days, total: x.engagement.window_days })],
    [t('usage.daily'), x.engagement.active_days ? fmt.duration(x.engagement.daily_seconds) : '0'],
    [t('usage.last'), x.last_watched_at ? fmt.relative(x.last_watched_at) : t('usage.never')],
    [t('usage.screens'), fmt.duration(x.last_30_days.total.seconds)],
    [t('usage.ips'), fmt.number(x.ips)],
    [t('usage.apps'), fmt.number(x.apps)],
  ]
})
const signed = (n: number) => fmt.number(n, { signDisplay: 'exceptZero' })
</script>

<template>
  <QueryError v-if="usage.error.value && !u" :error="usage.error.value" @retry="usage.refetch()" />
  <div v-else-if="!u" class="grid gap-4 sm:grid-cols-2 xl:grid-cols-4"><Skeleton v-for="i in 4" :key="i" class="h-36 rounded-xl" /></div>
  <div v-else class="flex flex-col gap-4">
    <p class="text-sm text-muted-foreground">{{ u.since ? t('usage.since', { date: fmt.date(at(u.since)) }) : t('usage.nothing') }}</p>

    <div class="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
      <StatCard v-for="x in tiles" :key="x.label" v-bind="x" />
    </div>

    <div class="grid gap-4 xl:grid-cols-2">
      <Card>
        <CardHeader>
          <CardTitle>{{ t('usage.engagement') }}</CardTitle>
          <CardDescription>{{ t('usage.engagementHint') }}</CardDescription>
        </CardHeader>
        <CardContent>
          <div class="flex items-center gap-3">
            <span class="text-3xl font-extrabold tabular">{{ u.engagement.score }}<span class="text-base font-medium text-muted-foreground">/100</span></span>
            <Badge :variant="tone[u.engagement.level]">{{ t(`usage.level.${u.engagement.level}`) }}</Badge>
          </div>
          <div class="mt-3 h-2 overflow-hidden rounded-full bg-muted" role="meter" :aria-label="t('usage.engagement')" aria-valuemin="0" aria-valuemax="100" :aria-valuenow="u.engagement.score">
            <div :class="['h-full rounded-full', bar[u.engagement.level]]" :style="{ width: `${u.engagement.score}%` }" />
          </div>
          <dl class="mt-4 divide-y text-sm">
            <div v-for="[name, value] in facts" :key="name" class="flex justify-between gap-4 py-2">
              <dt class="text-muted-foreground">{{ name }}</dt>
              <dd class="text-end font-medium tabular">{{ value }}</dd>
            </div>
          </dl>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>{{ t('usage.renewal') }}</CardTitle>
          <CardDescription>{{ t('usage.renewalHint') }}</CardDescription>
        </CardHeader>
        <CardContent>
          <p v-if="u.renewal.chance === null" class="text-sm">{{ t(`usage.reason.${u.renewal.reason}`) }}</p>
          <template v-else>
            <div class="flex items-center gap-3">
              <span class="text-3xl font-extrabold tabular">{{ fmt.percent(u.renewal.chance / 100, 0) }}</span>
              <Badge v-if="u.renewal.level" :variant="tone[u.renewal.level]">{{ t(`usage.level.${u.renewal.level}`) }}</Badge>
            </div>
            <div class="mt-3 h-2 overflow-hidden rounded-full bg-muted" role="meter" :aria-label="t('usage.renewal')" aria-valuemin="0" aria-valuemax="100" :aria-valuenow="u.renewal.chance">
              <div v-if="u.renewal.level" :class="['h-full rounded-full', bar[u.renewal.level]]" :style="{ width: `${u.renewal.chance}%` }" />
            </div>
            <dl class="mt-4 divide-y text-sm">
              <div v-for="f in u.renewal.factors" :key="f.code" class="flex justify-between gap-4 py-2">
                <dt class="text-muted-foreground">{{ t(`usage.factor.${f.code}`) }}</dt>
                <dd :class="['font-medium tabular', f.points < 0 && 'text-destructive']">{{ signed(f.points) }}</dd>
              </div>
            </dl>
          </template>
          <p class="mt-3 text-[13px] text-muted-foreground">{{ t('usage.renewals', { n: fmt.number(u.renewal.renewals) }, u.renewal.renewals) }}</p>
        </CardContent>
      </Card>
    </div>

    <Card>
      <CardHeader><CardTitle>{{ t('usage.trafficChart') }}</CardTitle></CardHeader>
      <CardContent><MetricChart :series="traffic" kind="bar" stacked unit="bytes" :height="200" :label="t('usage.trafficChart')" :summary="t('usage.month', { n: fmt.bytes(u.last_30_days.total.bytes) })" /></CardContent>
    </Card>
    <Card>
      <CardHeader><CardTitle>{{ t('usage.hoursChart') }}</CardTitle></CardHeader>
      <CardContent><MetricChart :series="hours" kind="bar" :height="180" :label="t('usage.hoursChart')" :summary="fmt.duration(u.engagement.online_seconds)" /></CardContent>
    </Card>

    <Card v-if="u.top.length">
      <CardHeader><CardTitle>{{ t('usage.top') }}</CardTitle></CardHeader>
      <CardContent>
        <ol class="divide-y text-sm">
          <li v-for="x in u.top" :key="`${x.kind}${x.id}`" class="flex items-center justify-between gap-4 py-2.5">
            <div class="min-w-0">
              <p class="font-medium [overflow-wrap:anywhere]">{{ x.name || `#${x.id}` }}</p>
              <p class="text-[13px] text-muted-foreground">{{ t(`usage.kind.${x.kind}`) }}</p>
            </div>
            <div class="shrink-0 text-end tabular">
              <p class="font-medium">{{ fmt.duration(x.seconds) }}</p>
              <p class="text-[13px] text-muted-foreground">{{ fmt.bytes(x.bytes) }}</p>
            </div>
          </li>
        </ol>
      </CardContent>
    </Card>
  </div>
</template>
