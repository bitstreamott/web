<script setup lang="ts">
import { ExternalLink, Unplug } from '@lucide/vue'
import { useMutation, useQuery, useQueryClient } from '@tanstack/vue-query'
import { useIntervalFn } from '@vueuse/core'
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { RouterLink } from 'vue-router'
import { toast } from 'vue-sonner'
import { connectionsApi } from '@/api/ops'
import CountryFlag from '@/components/common/CountryFlag.vue'
import QueryError from '@/components/common/QueryError.vue'
import ResponsiveDialog from '@/components/common/ResponsiveDialog.vue'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { useFormat } from '@/composables/useFormat'
import { useHideIps } from '@/composables/useHideIps'
import { maskIp } from '@/lib/ops'
import { useAuthStore } from '@/stores/auth'
import { watchTarget, type WatchTarget } from '@/composables/useWatchers'

/** Who is watching one channel, movie, episode or series now, without leaving the list.
 * One instance in AppLayout; open it with showWatchers(). The last target stays shown while it fades out. */
const model = watchTarget
const target = ref<WatchTarget | null>(model.value)
watch(model, (v) => v && (target.value = v))
const open = computed({ get: () => !!model.value, set: (v) => !v && (model.value = null) })

const { t } = useI18n()
const fmt = useFormat()
const auth = useAuthStore()
const qc = useQueryClient()
const hideIps = useHideIps()
const isAdmin = computed(() => auth.role === 'admin')
const canKill = computed(() => auth.can('connections:kill'))

// A series has no sessions of its own: its viewers are on its episodes.
const query = computed(() => {
  const x = target.value
  if (!x) return {}
  if (x.kind === 'line') return { line_id: x.id, per_page: 200 }
  return x.kind === 'series' ? { series_id: x.id, per_page: 200 } : { content_kind: x.kind, content_id: x.id, per_page: 200 }
})
const conns = useQuery({
  queryKey: computed(() => ['connections', 'watchers', query.value]),
  queryFn: () => connectionsApi.list(query.value),
  enabled: open,
  refetchInterval: 5000,
  meta: { silent: true },
})
// Oldest connection first. ISO timestamps sort as strings.
const rows = computed(() => [...(conns.data.value?.data ?? [])].sort((a, b) => a.started_at.localeCompare(b.started_at)))
const total = computed(() => conns.data.value?.meta.total ?? 0)
const isLine = computed(() => target.value?.kind === 'line')
const fullList = computed(() =>
  isLine.value ? { path: '/connections', query: { line_id: target.value?.id } } : target.value?.kind === 'series' ? '/connections' : { path: '/connections', query: { content_id: target.value?.id, content_kind: target.value?.kind } },
)

const now = ref(Date.now())
useIntervalFn(() => (now.value = Date.now()), 1000)
const online = (iso: string) => {
  const s = Math.max(0, Math.floor((now.value - new Date(iso).getTime()) / 1000))
  return `${Math.floor(s / 3600)}h ${Math.floor((s % 3600) / 60)}m ${s % 60}s`
}

const kill = useMutation({
  mutationFn: (sid: string) => connectionsApi.kill(sid),
  onSuccess: () => toast.success(t('ops.conns.killed')),
  onSettled: () => qc.invalidateQueries({ queryKey: ['connections'] }),
})
</script>

<template>
  <ResponsiveDialog
    v-model:open="open"
    :title="t(isLine ? 'ops.watchers.lineTitle' : 'ops.watchers.title', { name: target?.name ?? '' })"
    :description="conns.data.value ? t('ops.conns.total', { count: fmt.number(total) }, total) : undefined"
    class="sm:max-w-2xl"
  >
    <QueryError v-if="conns.isError.value && !conns.data.value" :error="conns.error.value" @retry="conns.refetch()" />
    <div v-else-if="conns.isPending.value" class="flex flex-col gap-2 py-1" aria-busy="true">
      <Skeleton v-for="i in 3" :key="i" class="h-12 w-full" />
    </div>
    <p v-else-if="!rows.length" class="py-6 text-center text-sm text-muted-foreground">{{ t(isLine ? 'ops.watchers.lineEmpty' : 'ops.watchers.empty') }}</p>
    <ul v-else class="divide-y">
      <li v-for="c in rows" :key="c.session_id" class="flex items-center gap-3 py-2">
        <div class="min-w-0 flex-1">
          <span v-if="isLine" class="font-medium">{{ c.content_name || '-' }}</span>
          <RouterLink v-else :to="`/lines/${c.line.id}`" class="font-medium hover:underline" @click="open = false">{{ c.line.username }}</RouterLink>
          <span v-if="target?.kind === 'series' && c.content_name" class="ml-1.5 text-xs text-muted-foreground">{{ c.content_name }}</span>
          <span class="flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground">
            <span class="inline-flex items-center gap-1 font-mono">
              <CountryFlag :code="c.country_code" />{{ c.ip ? (hideIps ? maskIp(c.ip) : c.ip) : t('ops.conns.ipHidden') }}
            </span>
            <span class="rounded bg-muted px-1 font-mono text-[10px] font-medium uppercase">{{ c.output }}</span>
            <span v-if="isAdmin && c.node_name">{{ c.node_name }}</span>
            <span v-if="c.user_agent" class="max-w-56 truncate" :title="c.user_agent">{{ c.user_agent }}</span>
          </span>
        </div>
        <time
          :datetime="c.started_at"
          :title="fmt.dateTime(c.started_at)"
          class="inline-block w-[5.75rem] shrink-0 rounded-md border border-success/25 bg-success/12 px-1 py-0.5 text-center font-mono text-[11px] font-medium whitespace-nowrap text-success tabular-nums"
        >{{ online(c.started_at) }}</time>
        <Button
          v-if="canKill"
          variant="ghost"
          size="icon-sm"
          class="text-destructive hover:bg-destructive/10 hover:text-destructive"
          :title="t('ops.conns.kill')"
          :aria-label="t('ops.conns.killFor', { name: c.line.username })"
          :disabled="kill.isPending.value"
          @click="kill.mutate(c.session_id)"
        >
          <Unplug />
        </Button>
      </li>
    </ul>
    <template #footer>
      <Button variant="outline" as-child>
        <RouterLink :to="fullList" @click="open = false"><ExternalLink /> {{ t('ops.watchers.openAll') }}</RouterLink>
      </Button>
    </template>
  </ResponsiveDialog>
</template>
