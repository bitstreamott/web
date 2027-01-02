<script setup lang="ts">
import { ChevronRight, CircleCheck, RefreshCw, X } from '@lucide/vue'
import { useMutation, useQuery, useQueryClient } from '@tanstack/vue-query'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { RouterLink } from 'vue-router'
import { modulesApi } from '@/api/modules'
import { dashboardApi } from '@/api/ops'
import PageHeader from '@/components/common/PageHeader.vue'
import QueryError from '@/components/common/QueryError.vue'
import StatusBadge from '@/components/common/StatusBadge.vue'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'
import { useFormat } from '@/composables/useFormat'
import { useNotices, type Notice } from '@/modules/notices'
import { sev, useAttention } from '@/pages/dashboard/attention'
import { nodeStatus } from '@/pages/nodes/nodeStatus'
import { useAuthStore } from '@/stores/auth'

/**
 * Everything that needs attention, from GET /dashboard (the same source as the
 * dashboard's attention row), plus the full list of problem streams and servers.
 */
const { t } = useI18n()
const fmt = useFormat()

const summary = useQuery({ queryKey: ['dashboard'], queryFn: dashboardApi.summary, refetchInterval: 15_000, meta: { silent: true } })
const d = computed(() => summary.data.value)
const attention = useAttention(d)
const auth = useAuthStore()
const notices = useNotices()
const qc = useQueryClient()
const dismiss = useMutation({
  mutationFn: (n: Notice) => modulesApi.dismissNotice(n.module_id, n.key),
  onSuccess: () => qc.invalidateQueries({ queryKey: ['modules', 'notices'] }),
})
const problems = computed(() => d.value?.problem_streams ?? [])
// The server's reason is English; code and node are translated here.
const problemReason = (s: (typeof problems.value)[number]) =>
  s.code === 'backup' ? t('ops.alerts.onBackup', { node: s.node }) : s.code === 'offline_video' ? t('ops.alerts.onOfflineVideo', { node: s.node }) : s.code === 'not_playing' ? t('ops.alerts.notPlaying', { node: s.node }) : undefined
const nodes = computed(() => [...(d.value?.nodes ?? [])].sort((a, b) => Number(a.status === 'online') - Number(b.status === 'online')))
</script>

<template>
  <PageHeader :title="t('nav.alerts')" :description="t('ops.alerts.subtitle')">
    <template #actions>
      <Button variant="outline" class="h-10 md:h-8" :disabled="summary.isFetching.value" @click="summary.refetch()">
        <RefreshCw :class="{ 'animate-spin': summary.isFetching.value }" /> {{ t('ops.alerts.refresh') }}
      </Button>
    </template>
  </PageHeader>

  <QueryError v-if="summary.isError.value && !d" :error="summary.error.value" @retry="summary.refetch()" />
  <div v-else-if="!d" class="flex flex-col gap-3"><Skeleton v-for="i in 3" :key="i" class="h-14 rounded-xl" /></div>
  <div v-else class="flex flex-col gap-4">
    <section :aria-label="t('dashboard.attention.title')">
      <div v-if="!attention.length" class="flex items-center gap-2 rounded-xl border border-success/25 bg-success/8 px-4 py-3 text-sm font-medium text-success">
        <CircleCheck class="size-4" aria-hidden="true" /> {{ t('dashboard.attention.allGood') }}
      </div>
      <ul v-else class="divide-y rounded-xl border bg-card">
        <li v-for="a in attention" :key="a.key">
          <component :is="a.to ? RouterLink : 'div'" :to="a.to" class="group flex min-h-12 items-center gap-3 px-4 py-3 transition-colors hover:bg-muted/50">
            <component :is="sev[a.severity].icon" :class="['size-4 shrink-0', sev[a.severity].cls]" aria-hidden="true" />
            <span class="sr-only">{{ t(`ops.alerts.severity.${a.severity}`) }}:</span>
            <span class="min-w-0 flex-1 text-sm">{{ a.text }}</span>
            <ChevronRight v-if="a.to" class="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
          </component>
        </li>
      </ul>
      <p class="mt-2 text-xs text-muted-foreground">{{ t('ops.alerts.updated', { time: fmt.dateTime(d.generated_at) }) }}</p>
    </section>

    <section v-if="notices.length" aria-labelledby="plugin-notices">
      <h2 id="plugin-notices" class="mb-2 text-sm font-semibold">{{ t('ops.alerts.plugins') }}</h2>
      <ul class="divide-y rounded-xl border bg-card">
        <li v-for="n in notices" :key="n.id" class="flex items-center gap-1 pr-2">
          <component
            :is="n.link ? RouterLink : 'div'"
            :to="n.link"
            :class="['flex min-h-12 min-w-0 flex-1 items-start gap-3 rounded-xl px-4 py-3', n.link && 'transition-colors hover:bg-muted/50']"
          >
            <component :is="sev[n.level].icon" :class="['mt-0.5 size-4 shrink-0', sev[n.level].cls]" aria-hidden="true" />
            <span class="sr-only">{{ t(`ops.alerts.severity.${n.level}`) }}:</span>
            <span class="min-w-0 flex-1 text-sm">
              <span class="block break-words">{{ n.title }}</span>
              <span v-if="n.body" class="mt-0.5 block break-words whitespace-pre-line text-muted-foreground">{{ n.body }}</span>
              <span class="mt-0.5 block text-xs text-muted-foreground">{{ n.module_name }} · {{ fmt.relative(Date.parse(n.updated_at)) }}</span>
            </span>
          </component>
          <Button
            v-if="auth.can('modules:write')"
            variant="ghost"
            size="icon"
            class="max-md:size-10"
            :aria-label="t('ops.alerts.dismiss', { title: n.title })"
            :disabled="dismiss.isPending.value"
            @click="dismiss.mutate(n)"
            ><X
          /></Button>
        </li>
      </ul>
    </section>

    <div class="grid gap-4 lg:grid-cols-2">
      <Card>
        <CardHeader>
          <CardTitle>{{ t('ops.alerts.streams') }}</CardTitle>
          <CardDescription>{{ t('ops.alerts.streamsHint') }}</CardDescription>
        </CardHeader>
        <CardContent>
          <p v-if="!problems.length" class="text-sm text-muted-foreground">{{ t('ops.alerts.noStreams') }}</p>
          <ul v-else class="divide-y">
            <li v-for="s in problems" :key="s.stream_id">
              <RouterLink :to="`/streams/${s.stream_id}`" class="flex min-h-11 items-center justify-between gap-3 py-2 hover:underline">
                <span class="min-w-0 truncate text-sm font-medium">{{ s.name || `#${s.stream_id}` }}</span>
                <StatusBadge :status="s.color === 'red' ? 'error' : 'backup'" :reason="problemReason(s)" size="sm" />
              </RouterLink>
            </li>
          </ul>
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>{{ t('ops.alerts.servers') }}</CardTitle>
          <CardDescription>{{ t('ops.alerts.serversHint') }}</CardDescription>
        </CardHeader>
        <CardContent>
          <p v-if="!nodes.length" class="text-sm text-muted-foreground">{{ t('ops.alerts.noServers') }}</p>
          <ul v-else class="divide-y">
            <li v-for="n in nodes" :key="n.id">
              <RouterLink :to="`/nodes/${n.id}`" class="flex min-h-11 items-center justify-between gap-3 py-2 hover:underline">
                <span class="min-w-0 truncate text-sm font-medium">{{ n.name }}</span>
                <span class="flex items-center gap-3 text-xs text-muted-foreground tabular">
                  <span v-if="n.status === 'online'">{{ t('ops.alerts.load', { cpu: fmt.percent((n.cpu_pct ?? 0) / 100, 0), mem: fmt.percent((n.mem_pct ?? 0) / 100, 0) }) }}</span>
                  <StatusBadge :status="nodeStatus(n.status)" size="sm" />
                </span>
              </RouterLink>
            </li>
          </ul>
        </CardContent>
      </Card>
    </div>
  </div>
</template>
