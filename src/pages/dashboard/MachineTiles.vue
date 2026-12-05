<script setup lang="ts">
import { useQuery } from '@tanstack/vue-query'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { RouterLink } from 'vue-router'
import { Server, ServerCog } from '@lucide/vue'
import { dashboardApi } from '@/api/ops'
import type { Machine } from '@/api/types'
import QueryError from '@/components/common/QueryError.vue'
import Sparkline from '@/components/common/Sparkline.vue'
import StatusBadge from '@/components/common/StatusBadge.vue'
import { Skeleton } from '@/components/ui/skeleton'
import { useFormat } from '@/composables/useFormat'
import { nodeStatus } from '@/pages/nodes/nodeStatus'

/**
 * "Machines": one status tile per control replica, node, node proxy and panel edge, with the
 * last hour per metric as a sparkline. One call (GET /dashboard/machines) every 10 s; vue-query
 * pauses it while the tab is hidden.
 */
defineProps<{ tileClass: string }>()
const { t } = useI18n()
const fmt = useFormat()

const q = useQuery({
  queryKey: ['dashboard', 'machines'],
  queryFn: dashboardApi.machines,
  refetchInterval: 10_000,
  meta: { silent: true },
})
const machines = computed(() => q.data.value?.machines ?? [])

type Key = Machine['metrics'][number]
const PCT = new Set<Key>(['cpu', 'mem', 'disk'])
function value(k: Key, v: number | undefined): string {
  if (v === undefined) return '-'
  if (PCT.has(k)) return fmt.percent(v / 100, 0)
  if (k === 'rx' || k === 'tx') return fmt.bitrate(v * 1e6)
  if (k === 'dr' || k === 'dw') return `${fmt.bytes(v * 1e6)}/s`
  if (k === 'rps') return fmt.number(v, { maximumFractionDigits: 1 })
  return fmt.number(v)
}
const hot = (k: Key, v: number) => (k === 'down' && v > 0) || (PCT.has(k) && v >= (k === 'disk' ? 85 : 90))

function cells(m: Machine) {
  return m.metrics.map((k) => {
    const now = m.now ? (m.now[k] ?? 0) : undefined
    return {
      k,
      text: m.online ? value(k, now) : '-',
      spark: m.points.map((p) => p[k] ?? 0),
      bad: now !== undefined && m.online && hot(k, now),
    }
  })
}
// A node on the panel machine is one tile: "Panel and {node}".
const label = (m: Machine) => (m.roles?.includes('control') ? t('machines.panelAnd', { name: m.name }) : m.name)
const status = (m: Machine) => (m.online ? 'online' : nodeStatus(m.status === 'online' ? 'offline' : m.status))
</script>

<template>
  <section class="col-span-12 grid grid-cols-12 gap-4" :aria-labelledby="'machines-title'" data-testid="machines">
    <div class="col-span-12 flex items-baseline justify-between gap-2">
      <h2 id="machines-title" class="text-base font-semibold">{{ t('machines.title') }}</h2>
      <span v-if="machines.length" class="text-xs text-muted-foreground">
        {{ t('machines.subtitle', { count: machines.length }, machines.length) }} · {{ t('machines.lastHour') }}
      </span>
    </div>
    <QueryError
      v-if="q.isError.value && !machines.length"
      compact
      class="col-span-12"
      :error="q.error.value"
      @retry="q.refetch()"
    />
    <template v-else-if="q.isPending.value">
      <Skeleton v-for="i in 3" :key="i" :class="[tileClass, 'h-72 rounded-xl']" />
    </template>
    <p
      v-else-if="!machines.length"
      class="col-span-12 rounded-xl border bg-card py-8 text-center text-sm text-muted-foreground"
    >
      {{ t('machines.empty') }}
    </p>
    <component
      :is="m.link ? RouterLink : 'article'"
      v-for="m in machines"
      v-else
      :key="`${m.kind}-${m.id}`"
      :to="m.link ?? undefined"
      :class="[
        tileClass,
        'flex min-w-0 flex-col gap-3 rounded-xl border bg-card p-5 text-card-foreground',
        m.link &&
          'transition-[border-color,box-shadow] hover:border-primary/35 hover:shadow-[0_6px_20px_-12px_color-mix(in_oklch,var(--primary)_45%,transparent)] focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none',
      ]"
    >
      <header class="flex items-start justify-between gap-2">
        <span class="grid size-9 shrink-0 place-items-center rounded-full border text-foreground/80" aria-hidden="true">
          <component :is="m.kind === 'control' ? ServerCog : Server" class="size-[18px]" />
        </span>
        <div class="min-w-0 flex-1">
          <span class="flex flex-wrap gap-1">
            <span
              v-for="k in m.roles?.length ? m.roles : [m.kind]"
              :key="k"
              class="inline-flex rounded-md bg-muted px-1.5 py-px text-[11px] font-medium text-muted-foreground"
              >{{ t(`machines.kind.${k}`) }}</span
            >
          </span>
          <h3 class="mt-1 truncate text-sm font-semibold" :title="label(m)">{{ label(m) }}</h3>
        </div>
        <div class="flex shrink-0 flex-col items-end gap-1">
          <StatusBadge :status="status(m)" size="sm" />
          <span v-if="m.online && m.uptime_s" class="text-[11px] text-muted-foreground tabular">{{
            t('machines.upFor', { time: fmt.duration(m.uptime_s) })
          }}</span>
        </div>
      </header>
      <p v-if="!m.online && !m.points.length" class="text-xs text-muted-foreground">{{ t('machines.offline') }}</p>
      <dl v-else class="grid grid-cols-2 gap-x-4 gap-y-2.5">
        <div v-for="c in cells(m)" :key="c.k" class="min-w-0">
          <div class="flex items-baseline justify-between gap-2">
            <dt class="truncate text-xs text-muted-foreground">{{ t(`machines.metric.${c.k}`) }}</dt>
            <dd :class="['shrink-0 text-[13px] font-semibold tabular', c.bad && 'text-destructive']">{{ c.text }}</dd>
          </div>
          <Sparkline
            fluid
            :data="c.spark"
            :max="PCT.has(c.k) ? 100 : undefined"
            :tone="c.bad ? 'destructive' : m.online ? 'primary' : 'muted'"
            class="mt-0.5"
          />
        </div>
      </dl>
      <p v-if="m.metrics.length === 1 && m.kind === 'control'" class="text-xs text-muted-foreground">
        {{ t('machines.unknown') }}
      </p>
    </component>
  </section>
</template>
