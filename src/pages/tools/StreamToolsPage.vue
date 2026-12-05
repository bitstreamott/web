<script setup lang="ts">
import { Play, RefreshCw, Replace, ScanSearch, Search, Server, Square } from '@lucide/vue'
import { useQuery } from '@tanstack/vue-query'
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { toast } from 'vue-sonner'
import { categoriesApi, nodesApi, streamsApi } from '@/api/content'
import { toastError } from '@/api/errors'
import { inChunks, toolsApi } from '@/api/tools'
import type { BulkResult, SourceReplaceResult } from '@/api/types'
import PageHeader from '@/components/common/PageHeader.vue'
import ResponsiveDialog from '@/components/common/ResponsiveDialog.vue'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Progress } from '@/components/ui/progress'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { confirm } from '@/composables/useConfirm'
import { useFormat } from '@/composables/useFormat'
import FilterSelect from '@/pages/content/shared/FilterSelect.vue'

/** XC_VM stream_tools: DNS (source) replacement and actions on every stream that matches a filter. */
const { t } = useI18n()
const fmt = useFormat()

const kind = ref('')
const category = ref('')
const node = ref('')
const kindOptions = computed(() => ['live', 'radio', 'created'].map((k) => ({ value: k, label: t(`tools.types.${k}`) })))
const cats = useQuery({ queryKey: ['tools', 'cats', 'live+radio'], queryFn: async () => [...(await categoriesApi.all('live')), ...(await categoriesApi.all('radio'))] })
const nodes = useQuery({ queryKey: ['tools', 'nodes'], queryFn: () => nodesApi.all() })
const catOptions = computed(() => (cats.data.value ?? []).map((c) => ({ value: String(c.id), label: c.name })))
const nodeOptions = computed(() => (nodes.data.value ?? []).map((n) => ({ value: String(n.id), label: n.name ?? String(n.id) })))
const filter = computed(() => ({
  category_id: category.value ? Number(category.value) : undefined,
  node_id: node.value ? Number(node.value) : undefined,
}))

// Find and replace.
const find = ref('')
const replace = ref('')
const preview = ref<SourceReplaceResult | null>(null)
watch([find, replace, kind, category, node], () => (preview.value = null))
const busy = ref(false)
async function runReplace(apply: boolean) {
  if (apply) {
    const ok = await confirm({
      title: t('tools.streams.replaceConfirm', { count: fmt.number(preview.value?.sources ?? 0) }, preview.value?.sources ?? 0),
      description: t('tools.streams.replaceConfirmBody'),
      confirmText: t('tools.streams.replaceApply'),
      destructive: true,
    })
    if (!ok) return
  }
  busy.value = true
  try {
    const r = await toolsApi.sourceReplace({ find: find.value, replace: replace.value, kind: kind.value === 'created' ? undefined : kind.value || undefined, ...filter.value, apply })
    preview.value = r
    if (apply) toast.success(t('tools.streams.replaced', { count: r.sources }, r.sources))
  } catch (e) {
    toastError(e)
  } finally {
    busy.value = false
  }
}

// Actions by filter.
const matchQ = useQuery({
  queryKey: ['tools', 'match', kind, filter],
  queryFn: async () => {
    const types = kind.value ? [kind.value] : ['live', 'radio', 'created']
    const all = await Promise.all(types.map((k) => toolsApi.match(k as 'live', filter.value)))
    return all.flatMap((r) => r.ids)
  },
})
const ids = computed(() => matchQ.data.value ?? [])
const moveTo = ref('')
const progress = ref<{ done: number; total: number; result?: BulkResult } | null>(null)
const progressOpen = computed({ get: () => progress.value !== null, set: (v) => !v && progress.value?.result && (progress.value = null) })

async function act(action: 'start' | 'stop' | 'restart' | 'probe' | 'move') {
  const list = [...ids.value]
  const ok = await confirm({
    title: t(`tools.streams.confirm.${action}`, { count: fmt.number(list.length) }, list.length),
    confirmText: t(`tools.streams.action.${action}`),
    destructive: action === 'stop',
  })
  if (!ok) return
  progress.value = { done: 0, total: list.length }
  try {
    // restart and probe wait on nodes per id: smaller calls keep the progress moving.
    const size = action === 'restart' || action === 'probe' ? 50 : 500
    const result = await inChunks(
      list,
      size,
      (chunk) =>
        action === 'move'
          ? toolsApi.edit('live', chunk, { nodes: { op: 'replace', ids: [Number(moveTo.value)] }, restart: false })
          : streamsApi.bulk(chunk, action),
      (n) => (progress.value!.done = n),
    )
    progress.value = { done: list.length, total: list.length, result }
  } catch (e) {
    progress.value = null
    toastError(e)
  }
}

const inputCls =
  'h-10 w-full rounded-lg border border-input bg-card px-3 text-base outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 md:h-9 md:text-sm dark:bg-input/30'
</script>

<template>
  <PageHeader pinned :title="t('nav.streamTools')" :description="t('tools.streams.subtitle')" />
  <div class="mb-4 flex flex-wrap gap-2">
    <FilterSelect v-model="kind" :label="t('tools.common.type')" :options="kindOptions" />
    <FilterSelect v-model="category" :label="t('tools.common.category')" :options="catOptions" />
    <FilterSelect v-model="node" :label="t('tools.common.node')" :options="nodeOptions" />
  </div>
  <div class="grid gap-6 lg:grid-cols-2">
    <Card>
      <CardHeader>
        <CardTitle class="text-base">{{ t('tools.streams.replaceTitle') }}</CardTitle>
        <CardDescription>{{ t('tools.streams.replaceHint') }}</CardDescription>
      </CardHeader>
      <CardContent class="flex flex-col gap-3">
        <label class="flex flex-col gap-1.5 text-sm font-medium">
          {{ t('tools.streams.find') }}
          <input v-model="find" :placeholder="'old.example.com:8080'" spellcheck="false" autocomplete="off" :class="[inputCls, 'font-mono']" />
        </label>
        <label class="flex flex-col gap-1.5 text-sm font-medium">
          {{ t('tools.streams.replace') }}
          <input v-model="replace" :placeholder="'new.example.com'" spellcheck="false" autocomplete="off" :class="[inputCls, 'font-mono']" />
        </label>
        <div class="flex flex-wrap gap-2">
          <Button variant="outline" :disabled="find.length < 3 || busy" @click="runReplace(false)"><Search /> {{ t('tools.streams.preview') }}</Button>
          <Button :disabled="!preview || preview.applied || preview.sources === 0 || busy" @click="runReplace(true)"><Replace /> {{ t('tools.streams.replaceApply') }}</Button>
        </div>
        <div v-if="preview" class="flex flex-col gap-2" aria-live="polite">
          <p class="text-sm">{{ t('tools.streams.matches', { sources: fmt.number(preview.sources), streams: fmt.number(preview.streams) }) }}</p>
          <ul class="flex flex-col gap-2 text-xs">
            <li v-for="(s, i) in preview.samples" :key="i" class="rounded-lg border p-2">
              <p class="font-medium">{{ s.name }}</p>
              <p class="break-all font-mono text-muted-foreground">{{ s.before }}</p>
              <p class="break-all font-mono">{{ s.after }}</p>
            </li>
          </ul>
          <p class="text-xs text-muted-foreground">{{ t('tools.streams.redacted') }}</p>
        </div>
      </CardContent>
    </Card>
    <Card>
      <CardHeader>
        <CardTitle class="text-base">{{ t('tools.streams.bulkTitle') }}</CardTitle>
        <CardDescription>{{ t('tools.streams.bulkHint', { count: fmt.number(ids.length) }, ids.length) }}</CardDescription>
      </CardHeader>
      <CardContent class="flex flex-col gap-4">
        <div class="flex flex-wrap gap-2">
          <Button variant="outline" :disabled="!ids.length" @click="act('start')"><Play /> {{ t('tools.streams.action.start') }}</Button>
          <Button variant="outline" :disabled="!ids.length" @click="act('stop')"><Square /> {{ t('tools.streams.action.stop') }}</Button>
          <Button variant="outline" :disabled="!ids.length" @click="act('restart')"><RefreshCw /> {{ t('tools.streams.action.restart') }}</Button>
          <Button variant="outline" :disabled="!ids.length" @click="act('probe')"><ScanSearch /> {{ t('tools.streams.action.probe') }}</Button>
        </div>
        <div class="flex flex-wrap items-end gap-2">
          <Select v-model="moveTo">
            <SelectTrigger :aria-label="t('tools.streams.moveTo')" class="h-10 w-56 md:h-8"><SelectValue :placeholder="t('tools.streams.moveTo')" /></SelectTrigger>
            <SelectContent class="max-h-72">
              <SelectItem v-for="o in nodeOptions" :key="o.value" :value="o.value">{{ o.label }}</SelectItem>
            </SelectContent>
          </Select>
          <Button :disabled="!ids.length || !moveTo" @click="act('move')"><Server /> {{ t('tools.streams.action.move') }}</Button>
        </div>
        <p class="text-xs text-muted-foreground">{{ t('tools.streams.moreInEdit') }}</p>
      </CardContent>
    </Card>
  </div>

  <ResponsiveDialog v-model:open="progressOpen" :title="t('tools.edit.progressTitle')">
    <div v-if="progress" class="flex flex-col gap-3 pb-2">
      <Progress :model-value="progress.total ? Math.round((progress.done / progress.total) * 100) : 0" :aria-label="t('tools.edit.progressTitle')" />
      <p class="text-sm tabular text-muted-foreground">{{ t('tools.edit.progress', { done: fmt.number(progress.done), total: fmt.number(progress.total) }) }}</p>
      <template v-if="progress.result">
        <p class="text-sm">{{ t('tools.edit.result', { ok: fmt.number(progress.result.succeeded.length), failed: fmt.number(progress.result.failed.length) }) }}</p>
        <ul v-if="progress.result.failed.length" class="max-h-40 list-disc overflow-y-auto pl-5 text-sm text-muted-foreground">
          <li v-for="f in progress.result.failed.slice(0, 100)" :key="f.id">#{{ f.id }}: {{ f.message }}</li>
        </ul>
      </template>
    </div>
    <template #footer>
      <Button size="lg" :disabled="!progress?.result" @click="progress = null">{{ t('tools.common.close') }}</Button>
    </template>
  </ResponsiveDialog>
</template>
