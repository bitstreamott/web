<script setup lang="ts">
import { NotebookPen, Trash2 } from '@lucide/vue'
import { useMutation, useQuery, useQueryClient } from '@tanstack/vue-query'
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { toast } from 'vue-sonner'
import { errorMessage } from '@/api/errors'
import { logsApi } from '@/api/logs'
import EmptyState from '@/components/common/EmptyState.vue'
import QueryError from '@/components/common/QueryError.vue'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { confirm } from '@/composables/useConfirm'
import { useFormat } from '@/composables/useFormat'
import { renderMarkdown } from '@/pages/content/shared/markdown'

/** Incident notes (saved AI answers) and the daily AI digests. */
const { t } = useI18n()
const fmt = useFormat()
const qc = useQueryClient()
const kind = ref<'' | 'note' | 'digest'>('')
const page = ref(1)
const q = useQuery({
  queryKey: computed(() => ['logs', 'notes', kind.value, page.value]),
  queryFn: () => logsApi.notes({ kind: kind.value || undefined, page: page.value, per_page: 20 }),
  meta: { silent: true },
})
const del = useMutation({
  mutationFn: (id: number) => logsApi.deleteNote(id),
  onSuccess: () => qc.invalidateQueries({ queryKey: ['logs', 'notes'] }),
  onError: (e) => toast.error(errorMessage(e)),
})
async function remove(id: number) {
  if (await confirm({ title: t('logs.notes.deleteTitle'), confirmText: t('logs.notes.delete'), destructive: true })) del.mutate(id)
}
const pages = computed(() => Math.max(1, Math.ceil((q.data.value?.meta.total ?? 0) / 20)))
</script>

<template>
  <div class="mb-4 flex flex-wrap gap-2">
    <Button v-for="k in ['', 'note', 'digest'] as const" :key="k" size="sm" :variant="kind === k ? 'default' : 'outline'" @click="(kind = k), (page = 1)">
      {{ t(`logs.notes.kind.${k || 'all'}`) }}
    </Button>
  </div>
  <QueryError v-if="q.isError.value" :error="q.error.value" @retry="q.refetch()" />
  <div v-else-if="q.isPending.value" class="space-y-3"><Skeleton v-for="i in 3" :key="i" class="h-32 w-full" /></div>
  <EmptyState v-else-if="!q.data.value?.data.length" :icon="NotebookPen" :title="t('logs.notes.empty')" :description="t('logs.notes.emptyHelp')" />
  <div v-else class="space-y-3">
    <article v-for="n in q.data.value.data" :key="n.id" class="rounded-xl border bg-card p-4">
      <header class="mb-2 flex flex-wrap items-center gap-2">
        <h3 class="font-medium">{{ n.title || t('logs.notes.untitled') }}</h3>
        <Badge variant="secondary">{{ t(`logs.notes.kind.${n.kind}`) }}</Badge>
        <span class="text-xs text-muted-foreground">{{ fmt.dateTime(n.created_at) }}<template v-if="n.author"> · {{ n.author.username }}</template></span>
        <Button size="icon-sm" variant="ghost" class="ml-auto" :aria-label="t('logs.notes.delete')" @click="remove(n.id)"><Trash2 /></Button>
      </header>
      <!-- Safe: renderMarkdown escapes all input and only emits its own tags. -->
      <!-- eslint-disable-next-line vue/no-v-html -->
      <div class="bs-markdown text-sm leading-relaxed" v-html="renderMarkdown(n.body)" />
    </article>
    <div v-if="pages > 1" class="flex items-center gap-2 text-sm">
      <Button size="sm" variant="outline" :disabled="page <= 1" @click="page--">{{ t('logs.prev') }}</Button>
      <span class="tabular">{{ page }} / {{ pages }}</span>
      <Button size="sm" variant="outline" :disabled="page >= pages" @click="page++">{{ t('logs.next') }}</Button>
    </div>
  </div>
</template>
