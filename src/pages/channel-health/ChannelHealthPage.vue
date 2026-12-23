<script setup lang="ts">
import { ChevronRight, RefreshCw, Search, X } from '@lucide/vue'
import { keepPreviousData, useQuery } from '@tanstack/vue-query'
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute, useRouter } from 'vue-router'
import { dashboardApi } from '@/api/ops'
import type { StabilityGroup, UnstableChannel } from '@/api/types'
import EmptyState from '@/components/common/EmptyState.vue'
import MetricChart from '@/components/common/MetricChart.vue'
import PageHeader from '@/components/common/PageHeader.vue'
import QueryError from '@/components/common/QueryError.vue'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Skeleton } from '@/components/ui/skeleton'
import { useFormat } from '@/composables/useFormat'
import AiExplain from '@/pages/content/shared/AiExplain.vue'
import ChannelDrawer from './ChannelDrawer.vue'
import HealthTabs from './HealthTabs.vue'
import OutageDrawer from './OutageDrawer.vue'
import { DOT, GROUPS, type Group, useReason } from './shared'

/** Live channels with trouble: how many, where the trouble is, and one drawer per channel or outage. State is in the URL. */
const { t } = useI18n()
const fmt = useFormat()
const reason = useReason()
const route = useRoute()
const router = useRouter()

const str = (k: string) => (typeof route.query[k] === 'string' ? (route.query[k]) : '')
const set = (o: Record<string, string | undefined>) => void router.replace({ query: { ...route.query, ...o } })

const HOURS = [6, 24, 168] as const
const hours = computed(() => HOURS.find((h) => h === Number(str('hours'))) ?? 6)
const setHours = (h: number) => set({ hours: h === 6 ? undefined : String(h), outage: undefined })

const q = useQuery({
  queryKey: computed(() => ['dashboard', 'stability', hours.value]),
  queryFn: () => dashboardApi.stability(hours.value),
  refetchInterval: 60_000,
  placeholderData: keepPreviousData,
  meta: { silent: true },
})
const s = computed(() => q.data.value)
const group = computed<Group>(() => GROUPS.find((g) => g === str('group')) ?? GROUPS.find((g) => s.value?.counts[g]) ?? 'dead')
const help = computed(() => t(`stability.${group.value}Help`, { n: s.value?.min_falls ?? 0 }))
const windowText = computed(() => (hours.value === 168 ? t('stability.days', { days: 7 }) : t('stability.window', { hours: hours.value })))

// Falls over time
const chart = computed(() =>
  (['together', 'own'] as const).map((k) => ({
    name: t(`stability.chart.${k}`),
    data: (s.value?.series ?? []).map((p) => [new Date(p.at).getTime(), p[k]] as [number, number]),
  })),
)
const chartSummary = computed(() => {
  const sum = (k: 'own' | 'together') => fmt.number((s.value?.series ?? []).reduce((a, p) => a + p[k], 0))
  return t('stability.chart.summary', { own: sum('own'), together: sum('together') })
})

// Where: provider and error, both filter the list. "-" stands for "no source".
const host = computed(() => str('host'))
const code = computed(() => str('reason'))
const hostKey = (h: string) => h || '-'
const bad = (g: StabilityGroup) => g.dead + g.unstable
const maxReason = computed(() => Math.max(1, ...(s.value?.reasons ?? []).map(bad)))
/** Picks a filter, and moves to a list that has something to show. */
function pick(k: 'host' | 'reason', g: StabilityGroup) {
  const v = k === 'host' ? hostKey(g.key) : g.key
  const next = group.value === 'outages' || !g[group.value] ? (g.dead ? 'dead' : 'unstable') : group.value
  set(str(k) === v ? { [k]: undefined } : { [k]: v, group: next })
}

// List
const search = ref(str('q'))
watch(search, (v) => set({ q: v.trim() || undefined }))
const SORTS = ['worst', 'viewers', 'name'] as const
const sort = ref<(typeof SORTS)[number]>('worst')
const channels = computed<UnstableChannel[]>(() => {
  if (!s.value || group.value === 'outages') return []
  const text = search.value.trim().toLowerCase()
  const out = s.value[group.value].filter(
    (c) =>
      (!host.value || hostKey(c.host) === host.value) &&
      (!code.value || c.reason === code.value) &&
      (!text || c.name.toLowerCase().includes(text) || c.host.includes(text)),
  )
  if (sort.value === 'viewers') out.sort((a, b) => b.viewers - a.viewers)
  if (sort.value === 'name') out.sort((a, b) => a.name.localeCompare(b.name))
  return out
})
const PAGE = 50
const shown = ref(PAGE)
watch([group, host, code, search, sort, hours], () => (shown.value = PAGE))

// Drawers
const channelId = computed(() => Number(str('channel')) || null)
const outageAt = computed(() => str('outage') || null)
const select = 'h-10 rounded-lg border border-input bg-card px-2 text-sm text-foreground md:h-8 dark:bg-input/30'
</script>

<template>
  <PageHeader :title="t('stability.title')" :description="t('stability.subtitle')">
    <template #actions>
      <div class="inline-flex rounded-lg border bg-card p-0.5" role="group" :aria-label="t('stability.period')">
        <button
          v-for="h in HOURS"
          :key="h"
          type="button"
          :aria-pressed="hours === h"
          :class="[
            'h-9 rounded-md px-3 text-[13px] font-medium transition-colors md:h-7',
            hours === h ? 'bg-primary text-primary-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground',
          ]"
          @click="setHours(h)"
        >
          {{ h === 168 ? t('stability.daysShort', { n: 7 }) : t('stability.hoursShort', { n: h }) }}
        </button>
      </div>
      <AiExplain
        :key="hours"
        :name="t('stability.title')"
        :subject="{ subject_type: 'channels', subject_id: String(hours) }"
        :title="t('stability.ai.general')"
        :description="t('stability.ai.description')"
        :label="t('stability.ai.analyze')"
      />
      <Button variant="outline" size="icon" class="size-10 md:size-8" :aria-label="t('dashboard.refresh')" :disabled="q.isFetching.value" @click="q.refetch()">
        <RefreshCw :class="q.isFetching.value && 'animate-spin motion-reduce:animate-none'" />
      </Button>
    </template>
  </PageHeader>
  <HealthTabs />

  <QueryError v-if="q.isError.value && !s" :error="q.error.value" @retry="q.refetch()" />
  <div v-else class="grid grid-cols-12 gap-4">
    <div class="col-span-12 grid grid-cols-3 gap-2 sm:gap-4" role="group" :aria-label="t('stability.title')">
      <template v-for="k in GROUPS" :key="k">
        <Skeleton v-if="!s" class="h-24 rounded-xl" />
        <button
          v-else
          type="button"
          :aria-pressed="group === k"
          :class="[
            'flex flex-col gap-1 rounded-xl border bg-card p-3 text-left transition-colors sm:p-4',
            group === k ? 'border-primary ring-1 ring-primary' : 'hover:bg-muted/50',
          ]"
          @click="set({ group: k })"
        >
          <span class="flex items-center gap-2 text-xs leading-tight text-muted-foreground sm:text-sm">
            <span :class="['size-2 shrink-0 rounded-full', s.counts[k] ? DOT[k] : 'bg-muted-foreground/40']" aria-hidden="true" />{{ t(`stability.${k}`) }}
          </span>
          <span class="text-2xl font-semibold tabular sm:text-3xl">{{ fmt.number(s.counts[k]) }}</span>
        </button>
      </template>
    </div>

    <Card class="col-span-12">
      <CardHeader>
        <CardTitle>{{ t('stability.chart.title') }}</CardTitle>
        <CardDescription>{{ windowText }}</CardDescription>
      </CardHeader>
      <CardContent>
        <Skeleton v-if="!s" class="h-44" />
        <MetricChart v-else :series="chart" kind="bar" stacked :height="180" :label="t('stability.chart.title')" :summary="chartSummary" />
      </CardContent>
    </Card>

    <Card class="col-span-12 lg:col-span-7">
      <CardHeader>
        <CardTitle>{{ t('stability.where.hosts') }}</CardTitle>
        <CardDescription>{{ t('stability.where.hostsHelp') }}</CardDescription>
      </CardHeader>
      <CardContent>
        <Skeleton v-if="!s" class="h-40" />
        <p v-else-if="!s.hosts.length" class="text-sm text-muted-foreground">{{ t('stability.none') }}</p>
        <ul v-else class="-mx-2 max-h-72 space-y-1 overflow-y-auto">
          <li v-for="h in s.hosts" :key="h.key">
            <button
              type="button"
              :aria-pressed="host === hostKey(h.key)"
              :title="t('stability.where.filter', { name: h.key || t('stability.where.noHost') })"
              :class="['w-full rounded-lg px-2 py-2 text-left text-sm transition-colors', host === hostKey(h.key) ? 'bg-accent text-accent-foreground' : 'hover:bg-muted/50']"
              @click="pick('host', h)"
            >
              <span class="flex items-baseline justify-between gap-3">
                <span class="min-w-0 truncate font-medium">{{ h.key || t('stability.where.noHost') }}</span>
                <span class="shrink-0 text-[13px] tabular">{{ t('stability.where.of', { bad: fmt.number(bad(h)), total: fmt.number(h.channels) }) }}</span>
              </span>
              <span class="mt-1.5 flex h-1.5 overflow-hidden rounded-full bg-muted" aria-hidden="true">
                <span class="bg-destructive" :style="{ width: `${(h.dead / Math.max(1, h.channels)) * 100}%` }" />
                <span class="bg-warning" :style="{ width: `${(h.unstable / Math.max(1, h.channels)) * 100}%` }" />
              </span>
              <span class="mt-1 block text-xs text-muted-foreground">
                {{ t('stability.where.dead', { count: h.dead }, h.dead) }}, {{ t('stability.where.unstable', { count: h.unstable }, h.unstable) }},
                {{ t('stability.where.mostly', { reason: reason(h.reason) }) }}
              </span>
            </button>
          </li>
        </ul>
      </CardContent>
    </Card>

    <Card class="col-span-12 lg:col-span-5">
      <CardHeader>
        <CardTitle>{{ t('stability.where.reasons') }}</CardTitle>
        <CardDescription>{{ windowText }}</CardDescription>
      </CardHeader>
      <CardContent>
        <Skeleton v-if="!s" class="h-40" />
        <p v-else-if="!s.reasons.length" class="text-sm text-muted-foreground">{{ t('stability.none') }}</p>
        <ul v-else class="-mx-2 max-h-72 space-y-1 overflow-y-auto">
          <li v-for="r in s.reasons" :key="r.key">
            <button
              type="button"
              :aria-pressed="code === r.key"
              :title="t('stability.where.filter', { name: reason(r.key) })"
              :class="['w-full rounded-lg px-2 py-2 text-left text-sm transition-colors', code === r.key ? 'bg-accent text-accent-foreground' : 'hover:bg-muted/50']"
              @click="pick('reason', r)"
            >
              <span class="flex items-baseline justify-between gap-3">
                <span class="min-w-0 truncate first-letter:uppercase">{{ reason(r.key) }}</span>
                <span class="shrink-0 text-[13px] tabular">{{ t('stability.list.count', { count: fmt.number(bad(r)) }, bad(r)) }}</span>
              </span>
              <span class="mt-1.5 flex h-1.5 overflow-hidden rounded-full bg-muted" aria-hidden="true">
                <span class="bg-destructive" :style="{ width: `${(r.dead / maxReason) * 100}%` }" />
                <span class="bg-warning" :style="{ width: `${(r.unstable / maxReason) * 100}%` }" />
              </span>
            </button>
          </li>
        </ul>
      </CardContent>
    </Card>

    <Card class="col-span-12 gap-0 overflow-hidden py-0">
      <div class="flex flex-wrap items-end justify-between gap-3 border-b p-4">
        <div class="min-w-0">
          <h2 class="text-base font-semibold">{{ t(`stability.${group}`) }}</h2>
          <p class="text-sm text-muted-foreground">{{ help }}</p>
        </div>
        <div v-if="group !== 'outages'" class="flex w-full flex-wrap items-center gap-2 sm:w-auto">
          <Button v-if="host || code" variant="outline" class="h-10 md:h-8" @click="set({ host: undefined, reason: undefined })">
            <X /> {{ t('stability.where.clear') }}
          </Button>
          <div class="relative min-w-0 flex-1 sm:w-64 sm:flex-none">
            <Search class="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
            <Input v-model="search" type="search" class="h-10 pl-8 md:h-8" :placeholder="t('stability.list.search')" :aria-label="t('stability.list.search')" />
          </div>
          <select v-model="sort" :class="select" :aria-label="t('stability.list.sort')">
            <option v-for="o in SORTS" :key="o" :value="o">{{ t(`stability.list.${o}`) }}</option>
          </select>
        </div>
      </div>

      <div v-if="!s" class="space-y-2 p-4"><Skeleton v-for="i in 5" :key="i" class="h-12" /></div>

      <template v-else-if="group === 'outages'">
        <EmptyState v-if="!s.outages.length" class="m-4" :title="t('stability.none')" />
        <ul v-else class="divide-y">
          <li v-for="o in s.outages" :key="o.at">
            <button type="button" class="group flex min-h-14 w-full items-center gap-4 px-4 py-2.5 text-left text-sm hover:bg-muted/50" @click="set({ outage: o.at })">
              <span class="min-w-0 flex-1">
                <span class="block font-medium">{{ t('stability.outage.row', { count: fmt.number(o.channels) }, o.channels) }}</span>
                <span class="block truncate text-xs text-muted-foreground">
                  {{ fmt.dateTime(o.at) }}<template v-if="o.host">, {{ t('stability.outage.sameHost', { count: fmt.number(o.host_channels), host: o.host }, o.host_channels) }}</template>
                </span>
              </span>
              <span :class="['shrink-0 text-[13px] tabular', o.still_down ? 'text-destructive' : 'text-success']">{{
                o.still_down ? t('stability.outage.stillDown', { count: fmt.number(o.still_down) }, o.still_down) : t('stability.outage.allBack')
              }}</span>
              <ChevronRight class="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
            </button>
          </li>
        </ul>
      </template>

      <template v-else>
        <EmptyState v-if="!channels.length" class="m-4" :title="s[group].length ? t('stability.noMatch') : t('stability.none')" />
        <ul v-else class="divide-y">
          <li v-for="c in channels.slice(0, shown)" :key="c.stream_id">
            <button
              type="button"
              class="grid min-h-14 w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1 px-4 py-2.5 text-left text-sm hover:bg-muted/50 md:grid-cols-[minmax(0,2fr)_minmax(0,1.5fr)_minmax(0,1.3fr)_7rem_1rem]"
              @click="set({ channel: String(c.stream_id) })"
            >
              <span class="min-w-0">
                <span class="block truncate font-medium">{{ c.name }}</span>
                <span class="block truncate text-xs text-muted-foreground">{{ c.host || t('stability.where.noHost') }}</span>
              </span>
              <span class="min-w-0 max-md:order-3 max-md:col-span-2">
                <span class="block truncate">{{ t(`stability.cause.${c.cause || 'unknown'}.title`) }}</span>
                <span class="block truncate text-xs text-muted-foreground">
                  {{ reason(c.reason) }}<template v-if="c.sources < 2">, {{ t('stability.list.noBackup').toLowerCase() }}</template>
                </span>
              </span>
              <span v-if="group === 'dead'" class="min-w-0 text-[13px] text-destructive tabular max-md:order-4 max-md:col-span-2">{{
                c.since ? t('stability.list.since', { time: fmt.dateTime(c.since) }) : t('stability.list.sinceBefore')
              }}</span>
              <span v-else class="min-w-0 text-[13px] tabular max-md:order-4 max-md:col-span-2">
                <span class="font-semibold">{{ t('stability.list.falls', { count: c.falls }, c.falls) }}</span>
                <span class="block text-xs text-muted-foreground">{{ t('stability.list.down', { time: fmt.duration(c.down_s) }) }}</span>
              </span>
              <span :class="['text-right text-[13px] tabular', !c.viewers && 'text-muted-foreground']">{{ t('stability.list.clients', { count: fmt.number(c.viewers) }, c.viewers) }}</span>
              <ChevronRight class="hidden size-4 text-muted-foreground md:block" aria-hidden="true" />
            </button>
          </li>
        </ul>
        <div v-if="channels.length > shown" class="border-t p-3 text-center">
          <Button variant="outline" @click="shown += PAGE">{{ t('stability.list.more') }}</Button>
        </div>
        <p v-if="s.counts[group] > s[group].length" class="border-t px-4 py-2 text-xs text-muted-foreground">
          {{ t('stability.list.capped', { shown: fmt.number(s[group].length), total: fmt.number(s.counts[group]) }) }}
        </p>
      </template>
    </Card>
  </div>

  <OutageDrawer :at="outageAt" :hours="hours" @close="set({ outage: undefined })" @channel="(id) => set({ outage: undefined, channel: String(id) })" />
  <ChannelDrawer :id="channelId" :hours="hours" @close="set({ channel: undefined })" />
</template>
