<script setup lang="ts">
import { useQuery } from '@tanstack/vue-query'
import { useIntervalFn } from '@vueuse/core'
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { linesApi } from '@/api/ops'
import CountryFlag from '@/components/common/CountryFlag.vue'
import QueryError from '@/components/common/QueryError.vue'
import { Skeleton } from '@/components/ui/skeleton'
import { useFormat } from '@/composables/useFormat'
import { useHideIps } from '@/composables/useHideIps'
import { maskIp } from '@/lib/ops'

/** What the client watches right now and for how long, counting every second. */
const props = defineProps<{ id: number }>()
const { t } = useI18n()
const fmt = useFormat()
const hideIps = useHideIps()
const now = ref(Date.now())
useIntervalFn(() => (now.value = Date.now()), 1000)
const conns = useQuery({
  queryKey: computed(() => ['lines', 'one', props.id, 'connections']),
  queryFn: () => linesApi.connections(props.id),
  refetchInterval: 10_000,
  meta: { silent: true },
})
const two = (n: number) => String(n).padStart(2, '0')
/** 1 d 02:03:04 */
function clock(since: string) {
  const s = Math.max(0, Math.floor((now.value - new Date(since).getTime()) / 1000))
  const d = Math.floor(s / 86400)
  return `${d ? `${d} d ` : ''}${two(Math.floor((s % 86400) / 3600))}:${two(Math.floor((s % 3600) / 60))}:${two(s % 60)}`
}
</script>

<template>
  <section class="mb-4 rounded-xl border bg-card p-4" :aria-label="t('ops.lines.watchingNow')">
    <h2 class="text-sm font-semibold">{{ t('ops.lines.watchingNow') }}</h2>
    <QueryError v-if="conns.error.value" compact :error="conns.error.value" @retry="conns.refetch()" />
    <Skeleton v-else-if="!conns.data.value" class="mt-3 h-12" />
    <p v-else-if="!conns.data.value.length" class="mt-1 text-sm text-muted-foreground">{{ t('ops.lines.notWatching') }}</p>
    <ul v-else class="mt-1 divide-y">
      <li v-for="c in conns.data.value" :key="c.session_id" class="flex flex-wrap items-center justify-between gap-x-6 gap-y-1 py-2.5">
        <div class="min-w-0 text-sm">
          <p class="font-medium">{{ c.content_name || `#${c.content_id}` }}</p>
          <p class="text-xs break-words text-muted-foreground">
            <CountryFlag :code="c.country_code" class="mr-1 align-[-3px]" />
            {{ [c.ip && (hideIps ? maskIp(c.ip) : c.ip), c.isp, c.user_agent, c.node_name, c.output.toUpperCase()].filter(Boolean).join(' · ') }}
          </p>
        </div>
        <div class="sm:text-right">
          <p class="text-xs text-muted-foreground">{{ t('logs.line.connectedFor') }}</p>
          <p class="tabular text-xl font-semibold" role="timer">{{ clock(c.started_at) }}</p>
          <p class="text-xs text-muted-foreground">{{ t('logs.line.since', { when: fmt.dateTime(c.started_at) }) }}</p>
        </div>
      </li>
    </ul>
  </section>
</template>
