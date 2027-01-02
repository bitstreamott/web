<script setup lang="ts">
import { CirclePlay, CircleStop, RotateCw, Trash2 } from '@lucide/vue'
import { useMutation, useQuery, useQueryClient } from '@tanstack/vue-query'
import { computed, nextTick, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { toast } from 'vue-sonner'
import { streamsApi } from '@/api/content'
import type { LogEntry, Stream } from '@/api/types'
import StatusBadge from '@/components/common/StatusBadge.vue'
import { Skeleton } from '@/components/ui/skeleton'
import { confirm } from '@/composables/useConfirm'
import { useFormat } from '@/composables/useFormat'
import AiExplain from '../shared/AiExplain.vue'
import { QK, healthReason, healthStatus, stateStatus } from '../shared/lib'
import TipButton from '../shared/TipButton.vue'
import LoadingRegion from '@/components/common/skeletons/LoadingRegion.vue'

/** Live state of a saved stream: health, per node stats, recent logs and start/stop/restart. */
const props = defineProps<{ stream: Stream }>()
/** activeSource: id of the saved source a node plays, so the badge follows it when the list is reordered. */
const emit = defineEmits<{ activeSource: [number | null] }>()
const { t, te } = useI18n()
const fmt = useFormat()
const qc = useQueryClient()

const stats = useQuery({
  queryKey: computed(() => [QK, 'stream-stats', props.stream.id]),
  queryFn: () => streamsApi.stats(props.stream.id),
  refetchInterval: 5000,
  meta: { silent: true },
})
const logs = useQuery({
  queryKey: computed(() => [QK, 'stream-logs', props.stream.id]),
  queryFn: () => streamsApi.logs(props.stream.id),
  refetchInterval: 10_000,
  meta: { silent: true },
})
const health = computed(() => stats.data.value?.health ?? props.stream.health)
const nodes = computed(() => stats.data.value?.nodes ?? [])
// A 0 bitrate between bursts only means nothing arrived in that sample: show
// the last real value while the channel runs, and clear it once it stops.
const lastKbps = new Map<string, number>()
const running = computed(() => ['running', 'fallback', 'starting', 'frozen', 'offline_video'].includes(health.value.state))
function held(key: string, v: number | null | undefined) {
  if (v) lastKbps.set(key, v)
  else if (!running.value) lastKbps.delete(key)
  return v || lastKbps.get(key) || 0
}
watch(nodes, (n) => emit('activeSource', n.find((x) => x.active_source_id != null)?.active_source_id ?? null), { immediate: true })

const level = ref<'all' | LogEntry['level']>('all')
const lines = computed(() => (logs.data.value?.data ?? []).filter((l) => level.value === 'all' || l.level === level.value))
const logBox = ref<HTMLElement | null>(null)
watch(lines, async () => {
  const el = logBox.value
  // Follow the tail only if the reader is already at the bottom.
  const atBottom = !el || el.scrollHeight - el.scrollTop - el.clientHeight < 40
  await nextTick()
  if (atBottom && logBox.value) logBox.value.scrollTop = logBox.value.scrollHeight
})

const op = useMutation({
  mutationFn: (o: 'start' | 'stop' | 'restart') => streamsApi[o](props.stream.id),
  onSuccess: (r, o) => {
    const failed = r.nodes?.filter((n) => n.accepted === false) ?? []
    if (failed.length)
      toast.warning(t('content.live.someFailed', { count: failed.length }, failed.length), {
        description: failed.map((f) => (f.code && te(`content.live.nodeErr.${f.code}`) ? t(`content.live.nodeErr.${f.code}`) : f.error)).join('\n'),
      })
    else toast.success(t(`content.streams.toast.${o}`, { name: props.stream.name }))
  },
  onSettled: () => {
    void qc.invalidateQueries({ queryKey: [QK, 'stream-stats', props.stream.id] })
    void qc.invalidateQueries({ queryKey: [QK, 'streams'] })
  },
})
const clearLogs = useMutation({
  mutationFn: () => streamsApi.clearLogs(props.stream.id),
  onSuccess: () => {
    toast.success(t('content.live.logsCleared'))
    return qc.invalidateQueries({ queryKey: [QK, 'stream-logs', props.stream.id] })
  },
})
async function stop() {
  const c = health.value.clients
  if (
    c > 0 &&
    !(await confirm({
      title: t('content.streams.confirmStopOne', { name: props.stream.name }),
      description: t('content.streams.confirmStopViewers', { count: c }, c),
      confirmText: t('content.actions.stop'),
    }))
  )
    return
  op.mutate('stop')
}
/** Why a node is on a backup or failing, in the reader's language (the node's own text is English). */
// A health cut is shown translated, with its numbers; other lines as sent.
const lineText = (l: (typeof lines.value)[number]) => {
  const h = l.health
  if (!l.code || !h || !te(`content.live.cut.${l.code}`)) return l.message
  const n = (v: number) => fmt.number(v, { maximumFractionDigits: 1 })
  return t(`content.live.cut.${l.code}`, {
    noMedia: n(h.no_media_s),
    limit: n(h.limit_s),
    silent: n(h.silent_s),
    b10: fmt.bytes(h.bytes_10s),
    b60: fmt.bytes(h.bytes_60s),
  })
}
const reasonText = (code?: string) => (code && te(`content.reasons.${code}`) ? t(`content.reasons.${code}`) : t('content.reasons.unavailable'))
function nodeReason(n: (typeof nodes.value)[number]) {
  if (n.state === 'fallback')
    return t('content.live.onBackup', { n: (n.active_source_position ?? 0) + 1, reason: n.last_error_code ? reasonText(n.last_error_code) : t('content.reasons.unavailable') })
  if (n.last_error_code) return reasonText(n.last_error_code)
  return n.last_error || undefined // node too old to send a code
}
// Starting a channel that runs on no server did nothing (persona-owner bug 3): say so instead.
const noServers = computed(() => stats.isSuccess.value && nodes.value.length === 0)
const levelCls: Record<string, string> = { error: 'text-destructive', warn: 'text-warning-foreground dark:text-warning', info: '', debug: 'text-muted-foreground' }
const time = (iso: string) => fmt.date(iso, { hour: '2-digit', minute: '2-digit', second: '2-digit' })
</script>

<template>
  <section aria-labelledby="live-title" class="rounded-xl border bg-card p-4">
    <div class="flex items-start justify-between gap-3">
      <div>
        <h2 id="live-title" class="text-base font-semibold">{{ t('content.live.title') }}</h2>
        <p class="mt-0.5 text-xs text-muted-foreground">{{ t('content.live.refresh') }}</p>
      </div>
      <StatusBadge :status="healthStatus({ enabled: stream.enabled, on_demand: stream.on_demand, health })" :reason="healthReason(health)" />
    </div>
    <dl class="mt-4 grid grid-cols-2 gap-3 text-sm">
      <div>
        <dt class="text-xs text-muted-foreground">{{ t('content.fields.viewers') }}</dt>
        <dd class="text-lg font-semibold tabular">{{ fmt.number(health.clients) }}</dd>
      </div>
      <div>
        <dt class="text-xs text-muted-foreground">{{ t('content.fields.bitrate') }}</dt>
        <dd class="text-lg font-semibold tabular">{{ held('all', health.bitrate_kbps) ? fmt.bitrate(held('all', health.bitrate_kbps) * 1000) : t('content.na') }}</dd>
      </div>
    </dl>
    <div class="mt-4 flex flex-wrap gap-1.5" role="group" :aria-label="t('content.live.actions')">
      <TipButton :label="t('content.actions.start')" :disabled="op.isPending.value || stream.enabled === false || noServers" @click="op.mutate('start')"><CirclePlay /></TipButton>
      <TipButton :label="t('content.actions.stop')" :disabled="op.isPending.value" @click="stop"><CircleStop /></TipButton>
      <TipButton :label="t('content.actions.restart')" :disabled="op.isPending.value || stream.enabled === false || noServers" @click="op.mutate('restart')"><RotateCw /></TipButton>
      <AiExplain :stream-id="stream.id" :name="stream.name" />
    </div>

    <p v-if="noServers" class="mt-3 rounded-lg border border-warning/40 bg-warning/10 p-3 text-sm" role="status">{{ t('content.live.noServersHint') }}</p>
    <h3 class="mt-5 mb-2 text-sm font-medium">{{ t('content.live.perNode') }}</h3>
    <Skeleton v-if="stats.isPending.value" class="h-16 w-full" />
    <p v-else-if="!nodes.length" class="text-sm text-muted-foreground">{{ t('content.live.noNodes') }}</p>
    <ul v-else class="flex flex-col gap-2">
      <li v-for="n in nodes" :key="n.node_id" class="rounded-lg border p-3 text-sm">
        <div class="flex items-center justify-between gap-2">
          <span class="truncate font-medium">{{ n.node_name || `#${n.node_id}` }}</span>
          <StatusBadge :status="stateStatus(n.state, stream.on_demand)" :reason="nodeReason(n)" size="sm" />
        </div>
        <dl class="mt-2 grid grid-cols-3 gap-2 text-xs">
          <div>
            <dt class="text-muted-foreground">{{ t('content.live.source') }}</dt>
            <dd class="tabular">{{ n.active_source_position != null ? t('content.sources.nth', { n: n.active_source_position + 1 }) : t('content.na') }}</dd>
          </div>
          <div>
            <dt class="text-muted-foreground">{{ t('content.fields.uptime') }}</dt>
            <dd class="tabular">{{ n.uptime_s ? fmt.duration(n.uptime_s) : t('content.na') }}</dd>
          </div>
          <div>
            <dt class="text-muted-foreground">{{ t('content.fields.viewers') }}</dt>
            <dd class="tabular">{{ fmt.number(n.clients ?? 0) }}</dd>
          </div>
          <div>
            <dt class="text-muted-foreground">{{ t('content.fields.bitrate') }}</dt>
            <dd class="tabular">{{ held(`n${n.node_id}`, n.input_bitrate_kbps) ? fmt.bitrate(held(`n${n.node_id}`, n.input_bitrate_kbps) * 1000) : t('content.na') }}</dd>
          </div>
          <div>
            <dt class="text-muted-foreground">{{ t('content.live.speed') }}</dt>
            <dd class="tabular">{{ n.speed ? `${fmt.number(n.speed, { maximumFractionDigits: 2 })}x` : t('content.na') }}</dd>
          </div>
          <div>
            <dt class="text-muted-foreground">{{ t('content.live.restarts') }}</dt>
            <dd class="tabular">{{ fmt.number(n.restarts_24h ?? 0) }}</dd>
          </div>
        </dl>
        <p v-if="n.slow_speed" class="mt-2 rounded-md border border-warning/40 bg-warning/10 px-2 py-1 text-xs" role="status">
          {{ t('content.live.slowSource', { speed: fmt.number(n.slow_speed, { maximumFractionDigits: 2 }) }) }}
        </p>
      </li>
    </ul>

    <div class="mt-5 mb-2 flex items-center justify-between gap-2">
      <h3 class="mr-auto text-sm font-medium">{{ t('content.live.logs') }}</h3>
      <label class="flex items-center gap-1.5 text-xs text-muted-foreground">
        {{ t('content.live.level') }}
        <select v-model="level" class="h-8 rounded-md border bg-card px-1.5 text-xs text-foreground">
          <option value="all">{{ t('content.filters.all') }}</option>
          <option value="error">{{ t('content.live.levels.error') }}</option>
          <option value="warn">{{ t('content.live.levels.warn') }}</option>
          <option value="info">{{ t('content.live.levels.info') }}</option>
          <option value="debug">{{ t('content.live.levels.debug') }}</option>
        </select>
      </label>
      <TipButton
        :label="t('content.live.clearLogs')"
        class="size-8"
        :disabled="clearLogs.isPending.value || !logs.data.value?.data.length"
        @click="clearLogs.mutate()"
      >
        <Trash2 />
      </TipButton>
    </div>
    <div
      ref="logBox"
      class="h-64 overflow-y-auto rounded-lg bg-muted/50 p-2 font-mono text-[11.5px] leading-relaxed"
      role="log"
      tabindex="0"
      :aria-label="t('content.live.logs')"
    >
      <LoadingRegion v-if="logs.isPending.value" class="flex flex-col gap-[7px] pt-1">
        <Skeleton v-for="(w, i) in ['w-3/4', 'w-1/2', 'w-5/6', 'w-2/3', 'w-3/5', 'w-4/5', 'w-1/2', 'w-2/3']" :key="i" :class="['h-3', w]" />
      </LoadingRegion>
      <p v-else-if="logs.isError.value" class="text-muted-foreground">{{ t('content.live.logsUnavailable') }}</p>
      <p v-else-if="!lines.length" class="text-muted-foreground">{{ t('content.live.noLogs') }}</p>
      <p v-for="(l, i) in lines" :key="i" :class="['break-all', levelCls[l.level]]">
        <span class="text-muted-foreground">{{ time(l.at) }}</span> {{ lineText(l) }}
      </p>
    </div>
  </section>
</template>
