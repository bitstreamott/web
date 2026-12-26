<script setup lang="ts">
import { Activity, ArrowDown, ArrowUp, ListVideo, MonitorOff, MonitorPlay, UserCheck, Users } from '@lucide/vue'
import { useQuery } from '@tanstack/vue-query'
import { usePreferredReducedMotion, useTransition } from '@vueuse/core'
import { computed, defineComponent, type Component } from 'vue'
import { useI18n } from 'vue-i18n'
import { RouterLink, type RouteLocationRaw } from 'vue-router'
import { dashboardApi } from '@/api/ops'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { useFormat } from '@/composables/useFormat'
import { useAuthStore } from '@/stores/auth'

/**
 * Live numbers under the topbar on every page (GET /stats/summary, same sources as the dashboard).
 * Polls every 10 s; vue-query pauses the interval while the tab is hidden.
 * Admins: viewers, streams online / offline, bandwidth in / out with a per node tooltip.
 * Resellers: their viewers and active lines. A caller without stats:read sees nothing.
 */
const { t } = useI18n()
const fmt = useFormat()
const auth = useAuthStore()

const q = useQuery({
  queryKey: ['stats', 'summary'],
  queryFn: () => dashboardApi.strip(),
  refetchInterval: 10_000,
  staleTime: 5_000,
  retry: false,
  meta: { silent: true },
})
const s = computed(() => q.data.value)

const reduced = usePreferredReducedMotion()
/** Number that eases to its new value (off with reduced motion). */
const Num = defineComponent({
  props: { value: { type: Number, required: true }, format: { type: Function, required: true } },
  setup(p) {
    const v = useTransition(() => p.value, { duration: 450, disabled: computed(() => reduced.value === 'reduce') })
    return () => (p.format as (n: number) => string)(v.value)
  },
})

type Item = { key: string; icon: Component; value: number; label: string; to: RouteLocationRaw; format: (n: number) => string; tone?: 'ok' | 'bad'; nodes?: 'rx' | 'tx' }
const count = (n: number) => fmt.number(Math.round(n))
const rate = (mbps: number) => fmt.bitrate(mbps * 1e6)

const items = computed<Item[]>(() => {
  const d = s.value
  if (!d) return []
  const out: Item[] = [
    { key: 'conns', icon: Activity, value: d.connections, label: t('live.connections', d.connections), to: '/connections', format: count },
    // Distinct lines watching now: one client on 3 screens counts once here.
    { key: 'users', icon: Users, value: d.online_lines, label: t('live.uniqueUsers', d.online_lines), to: '/connections', format: count },
  ]
  if (auth.role === 'reseller') {
    out.push({ key: 'lines', icon: UserCheck, value: d.lines_active ?? 0, label: t('live.linesActive', d.lines_active ?? 0), to: { path: '/lines', query: { status: 'active' } }, format: count })
    return out
  }
  const on = d.streams_online ?? 0
  const off = d.streams_offline ?? 0
  out.push(
    { key: 'on', icon: MonitorPlay, value: on, label: t('live.online'), to: { path: '/streams', query: { health: 'live' } }, format: count, tone: on > 0 ? 'ok' : undefined },
    { key: 'off', icon: MonitorOff, value: off, label: t('live.offline'), to: { path: '/streams', query: { health: 'red' } }, format: count, tone: off > 0 ? 'bad' : undefined },
  )
  // 24/7 channels count apart from live ones; the "off" chip only when one is down.
  const has247 = auth.can('channels_247')
  const con = has247 ? (d.created_online ?? 0) : 0
  const coff = has247 ? (d.created_offline ?? 0) : 0
  if (con || coff) out.push({ key: 'c-on', icon: ListVideo, value: con, label: t('live.createdOnline'), to: '/created-channels', format: count, tone: con > 0 ? 'ok' : undefined })
  if (coff) out.push({ key: 'c-off', icon: MonitorOff, value: coff, label: t('live.createdOffline'), to: '/created-channels', format: count, tone: 'bad' })
  if (d.bandwidth) {
    out.push(
      { key: 'rx', icon: ArrowDown, value: d.bandwidth.rx_mbps, label: t('live.in'), to: '/nodes', format: rate, nodes: 'rx' },
      { key: 'tx', icon: ArrowUp, value: d.bandwidth.tx_mbps, label: t('live.out'), to: '/nodes', format: rate, nodes: 'tx' },
    )
  }
  return out
})

const chip =
  'inline-flex h-7 shrink-0 items-center gap-1.5 rounded-md px-2 whitespace-nowrap text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none'
</script>

<template>
  <nav
    v-if="items.length"
    :aria-label="t('live.title')"
    :class="['no-scrollbar sticky top-14 z-20 flex h-10 items-center gap-1 overflow-x-auto border-b bg-background/90 px-3 text-sm backdrop-blur-md supports-[backdrop-filter]:bg-background/75 md:px-4', q.isError.value && 'opacity-60']"
  >
    <span class="mr-1 inline-flex shrink-0 items-center gap-1.5 text-xs font-medium text-muted-foreground" aria-hidden="true">
      <span class="relative flex size-2">
        <span class="absolute inline-flex size-full animate-ping rounded-full bg-success/60 motion-reduce:hidden" />
        <span class="relative inline-flex size-2 rounded-full bg-success" />
      </span>
      <span class="hidden sm:inline">{{ t('live.badge') }}</span>
    </span>
    <template v-for="it in items" :key="it.key">
      <Tooltip v-if="it.nodes && s?.bandwidth?.nodes.length">
        <TooltipTrigger as-child>
          <RouterLink :to="it.to" :class="chip">
            <component :is="it.icon" class="size-4" aria-hidden="true" />
            <span class="tabular font-medium text-foreground"><Num :value="it.value" :format="it.format" /></span>
            <span class="sr-only">{{ it.label }}</span>
          </RouterLink>
        </TooltipTrigger>
        <TooltipContent side="bottom" class="block p-2">
          <p class="mb-1 font-medium">{{ it.nodes === 'rx' ? t('live.inByNode') : t('live.outByNode') }}</p>
          <table class="text-xs">
            <tbody>
              <tr v-for="n in s.bandwidth.nodes" :key="n.id">
                <td class="pr-3">{{ n.name }}<span v-if="n.status !== 'online'" class="opacity-70"> ({{ t(`content.nodeStatus.${n.status}`) }})</span></td>
                <td class="tabular text-right">{{ rate(it.nodes === 'rx' ? n.rx_mbps : n.tx_mbps) }}</td>
              </tr>
            </tbody>
          </table>
        </TooltipContent>
      </Tooltip>
      <RouterLink
        v-else
        :to="it.to"
        :class="[chip, it.tone === 'bad' && 'bg-destructive/10 text-destructive hover:bg-destructive/15 hover:text-destructive']"
      >
        <component :is="it.icon" :class="['size-4', it.tone === 'ok' && 'text-success']" aria-hidden="true" />
        <span :class="['tabular font-medium', it.tone === 'bad' ? 'text-destructive' : 'text-foreground']"><Num :value="it.value" :format="it.format" /></span>
        <span :class="it.nodes ? 'sr-only' : 'text-xs'">{{ it.label }}</span>
      </RouterLink>
    </template>
  </nav>
</template>

<style scoped>
.no-scrollbar {
  scrollbar-width: none;
}
.no-scrollbar::-webkit-scrollbar {
  display: none;
}
</style>
