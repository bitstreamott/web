<script setup lang="ts">
import { CircleCheck, Download, LoaderCircle, Trash2 } from '@lucide/vue'
import { useMutation, useQuery } from '@tanstack/vue-query'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { opsNodesApi } from '@/api/ops'
import type { Node, NodePrograms } from '@/api/types'
import QueryError from '@/components/common/QueryError.vue'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'
import { confirm } from '@/composables/useConfirm'

/** The Python versions of the server: what plugins use and what an admin installs. */
const props = defineProps<{ node: Node }>()
const { t } = useI18n()
type Py = NodePrograms['python'][number]
/** Asked and not reported by the server yet. */
const pending = (p: Py) => p.state === 'installing' || (p.chosen && p.state === 'missing')
const q = useQuery({
  queryKey: computed(() => ['node', props.node.id, 'programs']),
  queryFn: () => opsNodesApi.programs(props.node.id),
  refetchInterval: (x) => (x.state.data?.python.some(pending) ? 3000 : 15_000),
  meta: { silent: true },
})
const offline = computed(() => props.node.status !== 'online')
const change = useMutation({
  mutationFn: ({ v, on }: { v: string; on: boolean }) => (on ? opsNodesApi.installPython(props.node.id, v) : opsNodesApi.removePython(props.node.id, v)),
  onSettled: () => void q.refetch(),
})
async function onRemove(v: string) {
  if (await confirm({ title: t('ops.nodes.python.removeTitle', { v }), description: t('ops.nodes.python.removeBody'), confirmText: t('ops.nodes.python.remove') })) change.mutate({ v, on: false })
}
const note = (p: Py) => [p.system && t('ops.nodes.python.system'), p.plugins.length && t('ops.nodes.python.usedBy', { list: p.plugins.join(', ') })].filter(Boolean).join('. ')
</script>

<template>
  <Card class="mb-6">
    <CardHeader>
      <CardTitle><h2>{{ t('ops.nodes.python.title') }}</h2></CardTitle>
      <CardDescription>{{ t('ops.nodes.python.hint') }}</CardDescription>
    </CardHeader>
    <CardContent class="space-y-3">
      <QueryError v-if="q.error.value && !q.data.value" compact :error="q.error.value" @retry="q.refetch()" />
      <Skeleton v-else-if="!q.data.value" class="h-24" />
      <p v-else-if="!q.data.value.supported" class="text-sm text-muted-foreground">{{ t('ops.nodes.python.unavailable') }}</p>
      <ul v-else class="divide-y rounded-lg border">
        <li v-for="p in q.data.value.python" :key="p.version" class="flex min-h-12 items-center gap-3 px-3 py-2 text-sm">
          <span class="min-w-0 flex-1">
            <span class="font-medium">Python {{ p.version }}</span> <span class="text-muted-foreground">{{ p.full }}</span>
            <span v-if="note(p)" class="block text-xs text-muted-foreground">{{ note(p) }}</span>
            <span v-if="p.error" class="block text-xs break-all text-destructive" role="alert">{{ p.error }}</span>
          </span>
          <span v-if="pending(p)" class="flex shrink-0 items-center gap-1.5 text-muted-foreground" role="status">
            <LoaderCircle class="size-4 animate-spin" aria-hidden="true" /> {{ t('ops.nodes.python.installing') }}
          </span>
          <span v-else-if="p.state === 'ready'" class="flex shrink-0 items-center gap-1.5 text-success"><CircleCheck class="size-4" aria-hidden="true" /> {{ t('ops.nodes.python.installed') }}</span>
          <Button v-else variant="outline" size="sm" class="h-10 shrink-0 md:h-8" :aria-label="t('ops.nodes.python.installOne', { v: p.version })" :disabled="offline || change.isPending.value" @click="change.mutate({ v: p.version, on: true })">
            <Download /> {{ t('ops.nodes.python.install') }}
          </Button>
          <Button v-if="p.chosen && !p.system && !p.plugins.length" variant="ghost" size="icon" class="size-10 shrink-0 md:size-8" :aria-label="t('ops.nodes.python.removeOne', { v: p.version })" :disabled="change.isPending.value" @click="onRemove(p.version)"><Trash2 /></Button>
        </li>
      </ul>
      <p v-if="offline" class="text-sm text-muted-foreground">{{ t('ops.nodes.sys.offline') }}</p>
    </CardContent>
  </Card>
</template>
