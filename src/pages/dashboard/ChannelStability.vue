<script setup lang="ts">
import { useQuery } from '@tanstack/vue-query'
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { RouterLink } from 'vue-router'
import { dashboardApi } from '@/api/ops'
import QueryError from '@/components/common/QueryError.vue'
import { Card } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { useFormat } from '@/composables/useFormat'

/** Dead channels, channels that keep falling and outages of many channels (GET /dashboard/stability, cached 60 s). */
const { t, te } = useI18n()
const fmt = useFormat()

const q = useQuery({
  queryKey: ['dashboard', 'stability'],
  queryFn: dashboardApi.stability,
  refetchInterval: 60_000,
  meta: { silent: true },
})
const s = computed(() => q.data.value)

const TABS = ['dead', 'unstable', 'outages'] as const
type Tab = (typeof TABS)[number]
const DOT = { dead: 'bg-destructive', unstable: 'bg-warning', outages: 'bg-info' } as const
const picked = ref<Tab>()
// Opens on the first group that has something, until the user picks one.
const tab = computed<Tab>({
  get: () => picked.value ?? TABS.find((k) => s.value?.counts[k]) ?? 'dead',
  set: (v) => (picked.value = v),
})
const reason = (code: string) => t(`content.reasons.${te(`content.reasons.${code}`) ? code : 'unavailable'}`)
</script>

<template>
  <Card class="col-span-12 gap-0 overflow-hidden py-0" data-testid="channel-stability">
    <QueryError v-if="q.isError.value && !s" compact class="m-4" :error="q.error.value" @retry="q.refetch()" />
    <Skeleton v-else-if="!s" class="m-3 h-8" />
    <Tabs v-else v-model="tab" class="gap-0">
      <div class="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 px-3 py-2">
        <TabsList class="group-data-horizontal/tabs:h-auto max-sm:grid max-sm:w-full" :aria-label="t('dashboard.stability.title')">
          <TabsTrigger v-for="k in TABS" :key="k" :value="k" class="h-10 gap-2 px-3 max-sm:justify-start md:h-7">
            <span :class="['size-2 rounded-full', s.counts[k] ? DOT[k] : 'bg-muted-foreground/40']" aria-hidden="true" />
            {{ t(`dashboard.stability.${k}`) }}
            <span class="font-semibold tabular">{{ fmt.number(s.counts[k]) }}</span>
          </TabsTrigger>
        </TabsList>
        <span class="text-xs text-muted-foreground">{{ t('dashboard.stability.window', { hours: s.window_hours }) }}</span>
      </div>

      <TabsContent v-for="k in ['dead', 'unstable'] as const" :key="k" :value="k" class="border-t">
        <p class="px-4 pt-3 pb-2 text-[13px] text-muted-foreground">{{ t(`dashboard.stability.${k}Help`) }}</p>
        <p v-if="!s[k].length" class="px-4 pb-4 text-sm">{{ t('dashboard.stability.none') }}</p>
        <ul v-else class="max-h-80 divide-y overflow-y-auto border-t">
          <li v-for="c in s[k]" :key="c.stream_id">
            <RouterLink
              :to="`/streams/${c.stream_id}`"
              class="flex min-h-11 flex-wrap items-center gap-x-4 gap-y-0.5 px-4 py-2 text-sm hover:bg-muted/50"
            >
              <span class="min-w-0 flex-1 basis-48">
                <span class="block truncate font-medium">{{ c.name }}</span>
                <span class="block truncate text-xs text-muted-foreground">
                  {{ reason(c.reason) }}<template v-if="c.host">, {{ c.host }}</template>
                </span>
              </span>
              <span v-if="k === 'dead'" class="text-[13px] text-destructive tabular">{{
                c.since
                  ? t('dashboard.stability.since', { time: fmt.dateTime(c.since) })
                  : t('dashboard.stability.sinceBefore', { hours: s.window_hours })
              }}</span>
              <template v-else>
                <span class="font-semibold tabular">{{ t('dashboard.stability.falls', { count: c.falls }, c.falls) }}</span>
                <span class="text-[13px] text-muted-foreground tabular">{{
                  t('dashboard.stability.down', { time: fmt.duration(c.down_s) })
                }}</span>
                <span v-if="c.last_fall_at" class="text-[13px] text-muted-foreground tabular">{{
                  t('dashboard.stability.last', { time: fmt.relative(c.last_fall_at) })
                }}</span>
              </template>
            </RouterLink>
          </li>
        </ul>
        <p v-if="s.counts[k] > s[k].length" class="border-t px-4 py-2 text-xs text-muted-foreground">
          {{ t('dashboard.stability.more', { shown: s[k].length, total: fmt.number(s.counts[k]) }) }}
        </p>
      </TabsContent>

      <TabsContent value="outages" class="border-t">
        <p class="px-4 pt-3 pb-2 text-[13px] text-muted-foreground">{{ t('dashboard.stability.outagesHelp') }}</p>
        <p v-if="!s.outages.length" class="px-4 pb-4 text-sm">{{ t('dashboard.stability.none') }}</p>
        <ul v-else class="max-h-80 divide-y overflow-y-auto border-t">
          <li v-for="o in s.outages" :key="o.at" class="flex min-h-11 flex-wrap items-center gap-x-4 gap-y-0.5 px-4 py-2 text-sm">
            <span class="min-w-0 flex-1 basis-48">
              <span class="block font-medium">{{
                t('dashboard.stability.together', { count: fmt.number(o.channels), time: fmt.dateTime(o.at) }, o.channels)
              }}</span>
              <span v-if="o.host" class="block truncate text-xs text-muted-foreground">{{
                t('dashboard.stability.sameHost', { count: fmt.number(o.host_channels), host: o.host }, o.host_channels)
              }}</span>
            </span>
            <span :class="['text-[13px] tabular', o.still_down ? 'text-destructive' : 'text-success']">{{
              o.still_down
                ? t('dashboard.stability.stillDown', { count: fmt.number(o.still_down) }, o.still_down)
                : t('dashboard.stability.allBack')
            }}</span>
          </li>
        </ul>
      </TabsContent>
    </Tabs>
  </Card>
</template>
