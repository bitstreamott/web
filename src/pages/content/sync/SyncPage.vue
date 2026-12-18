<script setup lang="ts">
import { CircleAlert, LoaderCircle, Pause, Pencil, Plus, RefreshCw, Trash2 } from '@lucide/vue'
import { useMutation, useQuery, useQueryClient } from '@tanstack/vue-query'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { RouterLink } from 'vue-router'
import { toast } from 'vue-sonner'
import { syncApi } from '@/api/content'
import type { SyncSource } from '@/api/types'
import EmptyState from '@/components/common/EmptyState.vue'
import PageHeader from '@/components/common/PageHeader.vue'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { confirm } from '@/composables/useConfirm'
import { useFormat } from '@/composables/useFormat'

/** Sincronizador: provider sources copied on a schedule (one per kind, one run at a time). */
const { t } = useI18n()
const fmt = useFormat()
const qc = useQueryClient()
const KEY = ['sync', 'sources']

// Poll while something is queued or running, so "last run" moves by itself.
const sources = useQuery({
  queryKey: KEY,
  queryFn: syncApi.list,
  refetchInterval: (q) => ((q.state.data ?? []).some((s) => s.requested_at || ['queued', 'running'].includes(s.last_job?.status ?? '')) ? 3000 : 30_000),
})
const refresh = () => qc.invalidateQueries({ queryKey: KEY })

const run = useMutation({
  mutationFn: (s: SyncSource) => syncApi.run(s.id),
  onSuccess: (_, s) => {
    toast.success(t('content.sync.queued', { name: s.name }))
    void refresh()
  },
})
const remove = useMutation({
  mutationFn: (s: SyncSource) => syncApi.remove(s.id),
  onSuccess: (_, s) => {
    toast.success(t('content.sync.deleted', { name: s.name }))
    void refresh()
  },
})
async function askRemove(s: SyncSource) {
  if (await confirm({ title: t('content.sync.deleteTitle', { name: s.name }), description: t('content.sync.deleteHint'), confirmText: t('content.sync.delete'), destructive: true }))
    remove.mutate(s)
}

const busy = (s: SyncSource) => !!s.requested_at || ['queued', 'running'].includes(s.last_job?.status ?? '')
const host = (u: string) => {
  try {
    return new URL(u).host
  } catch {
    return u
  }
}
function lastRun(s: SyncSource) {
  const j = s.last_job
  if (!j) return t('content.sync.never')
  if (j.status === 'queued' || j.status === 'running') return t('content.sync.running')
  const r = (j.result ?? {}) as Record<string, number>
  const when = fmt.dateTime(j.finished_at ?? j.created_at)
  if (j.status === 'failed') return t('content.sync.failedAt', { when })
  return t('content.sync.doneAt', { when, created: r.created ?? 0, removed: r.removed ?? 0 })
}
const items = computed(() => sources.data.value ?? [])
</script>

<template>
  <PageHeader :title="t('nav.sync')" :description="t('content.sync.subtitle')">
    <Button as-child>
      <RouterLink to="/sync/new"><Plus /> {{ t('content.sync.add') }}</RouterLink>
    </Button>
  </PageHeader>

  <div v-if="sources.isPending.value" class="flex flex-col gap-3">
    <Skeleton v-for="i in 2" :key="i" class="h-28 rounded-xl" />
  </div>
  <EmptyState v-else-if="!items.length" :icon="RefreshCw" :title="t('content.sync.emptyTitle')" :description="t('content.sync.emptyHint')">
    <Button as-child>
      <RouterLink to="/sync/new"><Plus /> {{ t('content.sync.add') }}</RouterLink>
    </Button>
  </EmptyState>
  <ul v-else class="flex flex-col gap-3">
    <li v-for="s in items" :key="s.id" class="flex flex-col gap-3 rounded-xl border bg-card p-4 sm:flex-row sm:items-center sm:justify-between">
      <div class="flex min-w-0 flex-col gap-1.5">
        <div class="flex flex-wrap items-center gap-2">
          <span class="font-medium">{{ s.name }}</span>
          <Badge v-if="!s.enabled" variant="outline"><Pause class="size-3" aria-hidden="true" /> {{ t('content.sync.paused') }}</Badge>
          <Badge v-for="k in s.kinds" :key="k" variant="secondary">{{ t(`content.kinds.${k}`) }}</Badge>
        </div>
        <span class="truncate font-mono text-xs text-muted-foreground">{{ host(s.url) }}</span>
        <span class="text-[13px] text-muted-foreground">
          {{ s.times.length ? t('content.sync.at', { times: s.times.join(', ') }) : t('content.sync.manualOnly') }}
          · {{ s.groups.length ? t('content.sync.someGroups', { n: s.groups.length }) : t('content.sync.allGroups') }}
        </span>
        <span :class="['flex items-center gap-1.5 text-[13px]', s.last_job?.status === 'failed' ? 'text-destructive' : 'text-muted-foreground']">
          <CircleAlert v-if="s.last_job?.status === 'failed'" class="size-3.5" aria-hidden="true" />
          <LoaderCircle v-else-if="busy(s)" class="size-3.5 animate-spin" aria-hidden="true" />
          {{ lastRun(s) }}
        </span>
      </div>
      <div class="flex shrink-0 items-center gap-2">
        <Button variant="outline" :disabled="busy(s) || !s.enabled" @click="run.mutate(s)">
          <RefreshCw :class="{ 'animate-spin': busy(s) }" /> {{ t('content.sync.runNow') }}
        </Button>
        <Button variant="ghost" size="icon" as-child :aria-label="t('content.sync.edit', { name: s.name })">
          <RouterLink :to="`/sync/${s.id}`"><Pencil /></RouterLink>
        </Button>
        <Button variant="ghost" size="icon" class="text-destructive" :aria-label="t('content.sync.deleteTitle', { name: s.name })" @click="askRemove(s)">
          <Trash2 />
        </Button>
      </div>
    </li>
  </ul>
</template>
