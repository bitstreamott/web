import { keepPreviousData, useQuery } from '@tanstack/vue-query'
import { useIntervalFn } from '@vueuse/core'
import { computed, ref, type Ref } from 'vue'
import { nodesApi } from '@/api/content'
import type { StreamNodeStats } from '@/api/types'
import { QK, useNodes } from './lib'

export type NodeStats = StreamNodeStats & { node_name: string }

/**
 * Per node stats (active source, uptime, which nodes run it) of the channels on screen,
 * for the live and 24/7 lists. The list endpoints only have the summary, so this reads
 * /nodes/{id}/streams once per node.
 * ponytail: one call per node every 7 s, fine for tens of nodes. Ask the API for these fields on the lists if it grows.
 */
export function useNodeStats(rowIds: Ref<number[]>) {
  const nodes = useNodes()
  const q = useQuery({
    queryKey: [QK, 'node-streams', rowIds],
    queryFn: async () => {
      const all = nodes.data.value ?? []
      const per = await Promise.all(all.map((n) => nodesApi.streams(n.id, rowIds.value).catch(() => [])))
      const map = new Map<number, NodeStats[]>()
      per.forEach((items, i) => {
        for (const it of items) {
          if (!it.stream_id || !it.stats) continue
          const arr = map.get(it.stream_id) ?? []
          arr.push({ ...it.stats, node_name: it.stats.node_name ?? all[i]?.name ?? all[i]?.hostname ?? '' })
          map.set(it.stream_id, arr)
        }
      })
      return map
    },
    enabled: computed(() => (nodes.data.value?.length ?? 0) > 0 && rowIds.value.length > 0),
    placeholderData: keepPreviousData,
    refetchInterval: 7000,
    meta: { silent: true },
  })
  const statsOf = (id: number) => q.data.value?.get(id) ?? []
  const onAir = (n: StreamNodeStats) => n.state === 'running' || n.state === 'fallback'

  // Ticks between the 7 s stats polls: uptime_s plus the time since that poll.
  const now = ref(Date.now())
  useIntervalFn(() => (now.value = Date.now()), 1000)
  /** Seconds on air on the node that has been on air longest; 0 when off air or still loading. */
  const uptime = (id: number) => {
    // While new rows load, the old rows' data stands in and dataUpdatedAt is 0:
    // "now minus 0" read as decades. Show nothing (the status word) until real data.
    if (q.isPlaceholderData.value || !q.dataUpdatedAt.value) return 0
    const up = Math.max(0, ...statsOf(id).map((n) => (onAir(n) ? (n.uptime_s ?? 0) : 0)))
    return up ? up + Math.max(0, Math.floor((now.value - q.dataUpdatedAt.value) / 1000)) : 0
  }
  /** The fixed "0h 0m 0s" box text, or undefined when off air. */
  const clock = (id: number) => {
    const sec = uptime(id)
    return sec ? `${Math.floor(sec / 3600)}h ${Math.floor((sec % 3600) / 60)}m ${sec % 60}s` : undefined
  }
  /** Restarts in the last 24 h on the node that restarted most. */
  const restarts = (id: number) => Math.max(0, ...statsOf(id).map((x) => x.restarts_24h ?? 0))
  /** True until stats for the rows on screen arrive (first load, or old page's data standing in). */
  const loading = computed(() => rowIds.value.length > 0 && (nodes.isPending.value || (!!nodes.data.value?.length && (q.isPlaceholderData.value || !q.data.value))))
  return { q, statsOf, onAir, uptime, clock, restarts, loading }
}
