<script setup lang="ts">
import { CircleAlert, LoaderCircle, Pause, Pencil, Plus, RefreshCw, Trash2 } from '@lucide/vue'
import { useMutation, useQuery, useQueryClient } from '@tanstack/vue-query'
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { RouterLink } from 'vue-router'
import { toast } from 'vue-sonner'
import { syncApi } from '@/api/content'
import type { SyncAddedItem, SyncSource } from '@/api/types'
import EmptyState from '@/components/common/EmptyState.vue'
import QueryError from '@/components/common/QueryError.vue'
import PageHeader from '@/components/common/PageHeader.vue'
import { Badge } from '@/components/ui/badge'
import { Progress } from '@/components/ui/progress'
import { Button } from '@/components/ui/button'
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet'
import { Skeleton } from '@/components/ui/skeleton'
import { confirm } from '@/composables/useConfirm'
import { useFormat } from '@/composables/useFormat'

/** Sincronizador: provider sources copied on a schedule (each in its own bouquets, one run at a time). */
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

// What a running sync is doing right now: its stage, how far it got and for how long.
function live(s: SyncSource) {
  const j = s.last_job
  if (!j || j.status !== 'running') return null
  const p = (j.progress ?? {})
  const total = p.total ?? 0
  const done = Math.min(p.done ?? 0, total)
  const stage = p.stage === 'reading_series' || p.stage === 'importing' ? p.stage : 'reading'
  const since = j.started_at ? Math.max(0, (Date.now() - new Date(j.started_at).getTime()) / 1000) : 0
  return { stage, done, total, pct: total ? (done / total) * 100 : 0, since }
}

// "See what came in": the items the last finished run created.
const shown = ref<SyncSource | null>(null)
const created = (s: SyncSource) => (s.last_job?.status === 'done' ? (((s.last_job.result ?? {}) as Record<string, number>).created ?? 0) : 0)
const added = useQuery({
  queryKey: computed(() => ['sync', 'added', shown.value?.id, shown.value?.last_job?.id]),
  queryFn: () => syncApi.added(shown.value!.id),
  enabled: computed(() => !!shown.value),
})
const editPath: Partial<Record<SyncAddedItem['kind'], string>> = { live: 'streams', radio: 'radio', created: 'created-channels', movie: 'movies', series: 'series' }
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
          <Button v-if="created(s)" variant="link" class="h-auto p-0 text-[13px]" @click="shown = s">{{ t('content.sync.showAdded') }}</Button>
        </span>
        <div v-if="live(s)" class="flex max-w-md flex-col gap-1.5 rounded-md border bg-muted/40 px-3 py-2 text-[13px]" aria-live="polite">
          <span class="font-medium">{{ t(`content.sync.now.${live(s)!.stage}`) }}</span>
          <template v-if="live(s)!.total">
            <Progress :model-value="live(s)!.pct" :aria-label="t(`content.sync.now.${live(s)!.stage}`)" />
            <span class="text-muted-foreground tabular">
              {{ t('content.sync.now.count', { done: fmt.number(live(s)!.done), total: fmt.number(live(s)!.total), pct: Math.floor(live(s)!.pct) }) }}
            </span>
          </template>
          <span class="text-muted-foreground">{{ t('content.sync.now.since', { time: fmt.duration(live(s)!.since) }) }}</span>
        </div>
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

  <Sheet :open="!!shown" @update:open="(v) => !v && (shown = null)">
    <SheetContent class="w-full overflow-y-auto sm:max-w-xl">
      <SheetHeader>
        <SheetTitle>{{ t('content.sync.addedTitle', { name: shown?.name ?? '' }) }}</SheetTitle>
        <SheetDescription>{{ t('content.sync.addedHint', { when: fmt.dateTime(shown?.last_job?.finished_at ?? shown?.last_job?.created_at ?? '') }) }}</SheetDescription>
      </SheetHeader>
      <div class="px-4 pb-4">
        <QueryError v-if="added.isError.value" :error="added.error.value" @retry="added.refetch()" />
        <div v-else-if="added.isPending.value" class="flex flex-col gap-2">
          <Skeleton v-for="i in 6" :key="i" class="h-10" />
        </div>
        <p v-else-if="!added.data.value?.data.length" class="text-sm text-muted-foreground">{{ t('content.sync.addedEmpty') }}</p>
        <template v-else>
          <p v-if="added.data.value.total > added.data.value.data.length" class="mb-2 text-sm text-muted-foreground">
            {{ t('content.sync.addedMore', { n: fmt.number(added.data.value.data.length), total: fmt.number(added.data.value.total) }) }}
          </p>
          <ul class="divide-y">
            <li v-for="it in added.data.value.data" :key="`${it.kind}-${it.id}`" class="flex items-center justify-between gap-3 py-2">
              <div class="flex min-w-0 flex-col">
                <RouterLink v-if="editPath[it.kind]" :to="`/${editPath[it.kind]}/${it.id}`" class="truncate text-sm font-medium hover:underline">{{ it.name }}</RouterLink>
                <span v-else class="truncate text-sm font-medium">{{ it.name }}</span>
                <span v-if="it.category" class="truncate text-xs text-muted-foreground">{{ it.category }}</span>
              </div>
              <Badge variant="secondary" class="shrink-0">{{ t(`content.sync.addedKinds.${it.kind}`) }}</Badge>
            </li>
          </ul>
        </template>
      </div>
    </SheetContent>
  </Sheet>
</template>
