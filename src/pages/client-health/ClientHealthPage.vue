<script setup lang="ts">
import { ChevronRight, RefreshCw, Search, X } from '@lucide/vue'
import { keepPreviousData, useQuery } from '@tanstack/vue-query'
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute, useRouter } from 'vue-router'
import { dashboardApi } from '@/api/ops'
import type { DevicePlays, StuckClient } from '@/api/types'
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
import HealthTabs from '@/pages/channel-health/HealthTabs.vue'
import ClientDrawer from './ClientDrawer.vue'

/** Clients that keep reopening live channels: who, on what app, and what they share. State is in the URL. */
const { t } = useI18n()
const fmt = useFormat()
const route = useRoute()
const router = useRouter()

const str = (k: string) => (typeof route.query[k] === 'string' ? route.query[k] : '')
const set = (o: Record<string, string | undefined>) => void router.replace({ query: { ...route.query, ...o } })

const HOURS = [6, 24, 168] as const
const hours = computed(() => HOURS.find((h) => h === Number(str('hours'))) ?? 6)
const windowText = computed(() => (hours.value === 168 ? t('stability.days', { days: 7 }) : t('stability.window', { hours: hours.value })))

const q = useQuery({
  queryKey: computed(() => ['dashboard', 'client-health', hours.value]),
  queryFn: () => dashboardApi.clientHealth(hours.value),
  refetchInterval: 60_000,
  placeholderData: keepPreviousData,
  meta: { silent: true },
})
const s = computed(() => q.data.value)

const GROUPS = ['clients', 'resale'] as const
const group = computed(() => GROUPS.find((g) => g === str('group')) ?? 'clients')
const help = computed(() => (group.value === 'resale' ? t('stuck.resaleHelp') : t('stuck.clientsHelp', { n: s.value?.min_reopens ?? 0, rate: s.value?.min_per_hour ?? 0 })))

const chart = computed(() => [{ name: t('stuck.chart.name'), data: (s.value?.series ?? []).map((p) => [new Date(p.at).getTime(), p.reopens] as [number, number]) }])
const chartSummary = computed(() => t('stuck.chart.summary', { count: fmt.number((s.value?.series ?? []).reduce((a, p) => a + p.reopens, 0)) }))

// Filters: app and format, ISP, channel. Each one points at the list below.
const deviceKey = (d: { device: string; output: string }) => `${d.device}|${d.output}`
const FILTERS = ['device', 'isp', 'channel'] as const
const filtered = computed(() => FILTERS.some((f) => str(f)))
const pick = (k: (typeof FILTERS)[number], v: string) => set({ [k]: str(k) === v ? undefined : v, group: undefined })
const clear = () => set({ device: undefined, isp: undefined, channel: undefined })

const allDevices = ref(false)
const devices = computed(() => (allDevices.value ? (s.value?.devices ?? []) : (s.value?.devices ?? []).slice(0, 8)))
/** Red: plays for nobody. Amber: for less than half. One client alone proves nothing. */
const tone = (d: DevicePlays) => (d.clients < 2 ? 'bg-muted-foreground/50' : !d.held ? 'bg-destructive' : d.held * 2 < d.clients ? 'bg-warning' : 'bg-success')

const search = ref(str('q'))
watch(search, (v) => set({ q: v.trim() || undefined }))
const rows = computed<StuckClient[]>(() => {
  const text = search.value.trim().toLowerCase()
  return (s.value?.[group.value] ?? []).filter(
    (c) =>
      (!str('device') || deviceKey(c) === str('device')) &&
      (!str('isp') || c.isp === str('isp')) &&
      (!str('channel') || String(c.stream_id) === str('channel')) &&
      (!text || [c.username, c.channel, c.device, c.isp].some((x) => x.toLowerCase().includes(text))),
  )
})
const PAGE = 50
const shown = ref(PAGE)
watch([group, rows], () => (shown.value = PAGE))
const clientId = computed(() => Number(str('client')) || null)
const watched = (n: number) => (n < 60 ? `${n} s` : fmt.duration(n))
</script>

<template>
  <PageHeader :title="t('stability.title')" :description="t('stuck.subtitle')">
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
          @click="set({ hours: h === 6 ? undefined : String(h) })"
        >
          {{ h === 168 ? t('stability.daysShort', { n: 7 }) : t('stability.hoursShort', { n: h }) }}
        </button>
      </div>
      <AiExplain
        :key="hours"
        :name="t('stuck.title')"
        :subject="{ subject_type: 'clients', subject_id: String(hours) }"
        :title="t('stuck.ai.clients')"
        :description="t('stuck.ai.description')"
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
    <div class="col-span-12 grid grid-cols-3 gap-2 sm:gap-4">
      <template v-for="k in GROUPS" :key="k">
        <Skeleton v-if="!s" class="h-24 rounded-xl" />
        <button
          v-else
          type="button"
          :aria-pressed="group === k"
          :class="['flex flex-col gap-1 rounded-xl border bg-card p-3 text-left transition-colors sm:p-4', group === k ? 'border-primary ring-1 ring-primary' : 'hover:bg-muted/50']"
          @click="set({ group: k, device: undefined, isp: undefined, channel: undefined })"
        >
          <span class="flex items-center gap-2 text-xs leading-tight text-muted-foreground sm:text-sm">
            <span :class="['size-2 shrink-0 rounded-full', s.counts[k] && k === 'clients' ? 'bg-destructive' : 'bg-muted-foreground/40']" aria-hidden="true" />{{ t(`stuck.${k}`) }}
          </span>
          <span class="text-2xl font-semibold tabular sm:text-3xl">{{ fmt.number(s.counts[k]) }}</span>
        </button>
      </template>
      <Skeleton v-if="!s" class="h-24 rounded-xl" />
      <div v-else class="flex flex-col gap-1 rounded-xl border bg-card p-3 sm:p-4">
        <span class="text-xs leading-tight text-muted-foreground sm:text-sm">{{ t('stuck.watching') }}</span>
        <span class="text-2xl font-semibold tabular sm:text-3xl">{{ fmt.number(s.watching) }}</span>
      </div>
    </div>

    <Card class="col-span-12 gap-0 overflow-hidden py-0">
      <div class="flex flex-wrap items-end justify-between gap-3 border-b p-4">
        <div class="min-w-0">
          <h2 class="text-base font-semibold">{{ t(`stuck.${group}`) }}</h2>
          <p class="text-sm text-muted-foreground">{{ help }}</p>
        </div>
        <div class="flex w-full flex-wrap items-center gap-2 sm:w-auto">
          <Button v-if="filtered" variant="outline" class="h-10 md:h-8" @click="clear"><X /> {{ t('stability.where.clear') }}</Button>
          <div class="relative min-w-0 flex-1 sm:w-72 sm:flex-none">
            <Search class="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
            <Input v-model="search" type="search" class="h-10 pl-8 md:h-8" :placeholder="t('stuck.list.search')" :aria-label="t('stuck.list.search')" />
          </div>
        </div>
      </div>
      <div v-if="!s" class="space-y-2 p-4"><Skeleton v-for="i in 5" :key="i" class="h-12" /></div>
      <EmptyState v-else-if="!rows.length" class="m-4" :title="s[group].length ? t('stuck.noMatch') : t('stuck.none')" />
      <ul v-else class="divide-y">
        <li v-for="c in rows.slice(0, shown)" :key="c.line_id">
          <button
            type="button"
            class="grid min-h-14 w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1 px-4 py-2.5 text-left text-sm hover:bg-muted/50 md:grid-cols-[minmax(0,1.2fr)_minmax(0,1.5fr)_minmax(0,1.8fr)_9rem_1rem]"
            @click="set({ client: String(c.line_id) })"
          >
            <span class="min-w-0">
              <span class="block truncate font-medium">{{ c.username }}</span>
              <span class="block truncate text-xs text-muted-foreground">{{ c.isp || t('stuck.noIsp') }}</span>
            </span>
            <span class="min-w-0 max-md:order-3 max-md:col-span-2">
              <span class="block truncate">{{ c.device || t('stuck.silent') }}, {{ c.output.toUpperCase() }}</span>
              <span class="block truncate text-xs text-muted-foreground">{{ c.channel || `#${c.stream_id}` }}</span>
            </span>
            <span class="min-w-0 max-md:order-4 max-md:col-span-2">
              <span class="block truncate">{{ t(`stuck.cause.${c.cause || 'unknown'}.title`) }}</span>
              <span class="block truncate text-xs text-muted-foreground tabular">{{ t('stuck.causeOf', { count: fmt.number(c.cause_reopens), total: fmt.number(c.reopens) }) }}</span>
            </span>
            <span class="text-right text-[13px] tabular">
              <span class="block font-semibold">{{ t('stuck.list.reopens', { count: fmt.number(c.reopens) }, c.reopens) }}</span>
              <span class="block text-xs text-muted-foreground">{{ t('stuck.list.watched', { time: watched(c.watched_s) }) }}</span>
            </span>
            <ChevronRight class="hidden size-4 text-muted-foreground md:block" aria-hidden="true" />
          </button>
        </li>
      </ul>
      <div v-if="rows.length > shown" class="border-t p-3 text-center">
        <Button variant="outline" @click="shown += PAGE">{{ t('stability.list.more') }}</Button>
      </div>
    </Card>

    <Card class="col-span-12">
      <CardHeader>
        <CardTitle>{{ t('stuck.devices.title') }}</CardTitle>
        <CardDescription>{{ t('stuck.devices.help') }}</CardDescription>
      </CardHeader>
      <CardContent>
        <Skeleton v-if="!s" class="h-40" />
        <p v-else-if="!s.devices.length" class="text-sm text-muted-foreground">{{ t('stuck.none') }}</p>
        <template v-else>
          <ul class="-mx-2 grid gap-x-6 gap-y-1 lg:grid-cols-2">
            <li v-for="d in devices" :key="deviceKey(d)">
              <component
                :is="d.stuck ? 'button' : 'div'"
                :type="d.stuck ? 'button' : undefined"
                :aria-pressed="d.stuck ? str('device') === deviceKey(d) : undefined"
                :class="['block w-full rounded-lg px-2 py-2 text-left text-sm transition-colors', str('device') === deviceKey(d) ? 'bg-accent text-accent-foreground' : d.stuck && 'hover:bg-muted/50']"
                @click="d.stuck && pick('device', deviceKey(d))"
              >
                <span class="flex items-baseline justify-between gap-3">
                  <span class="min-w-0 truncate font-medium">{{ d.device }}, {{ d.output.toUpperCase() }}</span>
                  <span v-if="d.stuck" class="shrink-0 text-[13px] text-destructive tabular">{{ t('stuck.devices.stuck') }}: {{ fmt.number(d.stuck) }}</span>
                </span>
                <span class="mt-1.5 flex h-1.5 overflow-hidden rounded-full bg-muted" aria-hidden="true">
                  <span :class="tone(d)" :style="{ width: `${Math.max(2, (d.held / Math.max(1, d.clients)) * 100)}%` }" />
                </span>
                <span class="mt-1 block text-xs text-muted-foreground tabular">{{ t('stuck.devices.held') }}: {{ t('stuck.devices.of', { held: fmt.number(d.held), total: fmt.number(d.clients) }) }}</span>
              </component>
            </li>
          </ul>
          <Button v-if="s.devices.length > 8" variant="outline" class="mt-3 h-10 md:h-8" @click="allDevices = !allDevices">{{ allDevices ? t('stuck.devices.showLess') : t('stuck.devices.showAll') }}</Button>
        </template>
      </CardContent>
    </Card>

    <Card v-for="k in (['channels', 'isps'] as const)" :key="k" class="col-span-12 lg:col-span-6">
      <CardHeader>
        <CardTitle>{{ t(`stuck.${k}.title`) }}</CardTitle>
        <CardDescription>{{ windowText }}</CardDescription>
      </CardHeader>
      <CardContent>
        <Skeleton v-if="!s" class="h-40" />
        <p v-else-if="!s[k].length" class="text-sm text-muted-foreground">{{ t('stuck.none') }}</p>
        <ul v-else class="-mx-2 max-h-72 space-y-1 overflow-y-auto">
          <li v-for="g in s[k]" :key="g.key + g.id">
            <button
              type="button"
              :aria-pressed="str(k === 'isps' ? 'isp' : 'channel') === (k === 'isps' ? g.key : String(g.id))"
              :class="[
                'flex w-full items-baseline justify-between gap-3 rounded-lg px-2 py-2 text-left text-sm transition-colors',
                str(k === 'isps' ? 'isp' : 'channel') === (k === 'isps' ? g.key : String(g.id)) ? 'bg-accent text-accent-foreground' : 'hover:bg-muted/50',
              ]"
              @click="k === 'isps' ? pick('isp', g.key) : pick('channel', String(g.id))"
            >
              <span class="min-w-0 truncate font-medium">{{ g.key || `#${g.id}` }}</span>
              <span class="shrink-0 text-[13px] tabular">{{ t('stuck.group', { stuck: fmt.number(g.stuck), total: fmt.number(g.clients) }) }}</span>
            </button>
          </li>
        </ul>
      </CardContent>
    </Card>

    <Card class="col-span-12">
      <CardHeader>
        <CardTitle>{{ t('stuck.chart.title') }}</CardTitle>
        <CardDescription>{{ windowText }}</CardDescription>
      </CardHeader>
      <CardContent>
        <Skeleton v-if="!s" class="h-44" />
        <MetricChart v-else :series="chart" kind="bar" :height="180" :label="t('stuck.chart.title')" :summary="chartSummary" />
      </CardContent>
    </Card>
  </div>

  <ClientDrawer :id="clientId" :hours="hours" @close="set({ client: undefined })" />
</template>
