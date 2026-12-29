<script setup lang="ts">
import { PencilLine, RefreshCw } from '@lucide/vue'
import { useQuery, useQueryClient } from '@tanstack/vue-query'
import { computed, reactive, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute, useRouter } from 'vue-router'
import { toast } from 'vue-sonner'
import { bouquetsApi, categoriesApi, epgApi, nodesApi, systemApi, tmdbApi } from '@/api/content'
import { toastError } from '@/api/errors'
import { inChunks, toolsApi, type EditType } from '@/api/tools'
import type { NoticeChoices } from '@/api/notices'
import type { BulkResult, CategoryKind, ListOp, ScheduledRestart } from '@/api/types'
import PageHeader from '@/components/common/PageHeader.vue'
import ResponsiveDialog from '@/components/common/ResponsiveDialog.vue'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Checkbox } from '@/components/ui/checkbox'
import { Progress } from '@/components/ui/progress'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Switch } from '@/components/ui/switch'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { confirm } from '@/composables/useConfirm'
import { useFormat } from '@/composables/useFormat'
import { useAuthStore } from '@/stores/auth'
import FilterSelect from '@/pages/content/shared/FilterSelect.vue'
import NoticePicker from '@/pages/settings/notices/NoticePicker.vue'
import ScheduledRestartField from '@/pages/content/streams/ScheduledRestartField.vue'
import ItemPicker from './ItemPicker.vue'

/**
 * Mass edit of streams, movies, series and episodes. Tick "Change" on a field to
 * send it; unticked fields stay as they are. Lists (bouquets, nodes) add, remove or replace.
 * The work goes to the type's bulk endpoint ("update" action), 500 ids per call.
 */
const { t } = useI18n()
const fmt = useFormat()
const auth = useAuthStore()
const route = useRoute()
const router = useRouter()
const qc = useQueryClient()

const allTypes: EditType[] = ['live', 'radio', 'created', 'movie', 'series', 'episode']
const tabs = computed(() => allTypes.filter((k) => auth.can(['movie', 'series', 'episode'].includes(k) ? 'vod:write' : 'streams:write')))
const type = computed<EditType>({
  get: () => (tabs.value.includes(route.query.type as EditType) ? (route.query.type as EditType) : (tabs.value[0] ?? 'live')),
  set: (v) => void router.replace({ query: { type: v } }),
})
const stream = computed(() => ['live', 'radio', 'created'].includes(type.value))
const selected = ref<number[]>([])

type Kind = 'category' | 'list' | 'bool' | 'number' | 'select' | 'node' | 'text' | 'epg' | 'restart' | 'notices'
interface Field {
  key: string
  kind: Kind
  types: EditType[]
  options?: string[]
  min?: number
  max?: number
  step?: number
}
const NONE = 'none'
const S: EditType[] = ['live', 'radio', 'created']
const fields: Field[] = [
  { key: 'category_id', kind: 'category', types: [...S, 'movie', 'series'] },
  { key: 'bouquets', kind: 'list', types: [...S, 'movie', 'series'] },
  { key: 'nodes', kind: 'list', types: S },
  { key: 'enabled', kind: 'bool', types: allTypes },
  { key: 'on_demand', kind: 'bool', types: S },
  // idle_timeout_s is gone: nodes always use the panel setting (Settings, streaming).
  { key: 'mode', kind: 'select', types: ['live', 'radio'], options: ['ffmpeg', 'llod_ffmpeg', 'llod', 'direct'] },
  { key: 'dash_output', kind: 'select', types: S, options: ['off', 'on', 'all_qualities'] },
  { key: 'ffmpeg_version', kind: 'select', types: ['live', 'radio'], options: [NONE] },
  { key: 'scheduled_restart', kind: 'restart', types: ['live', 'radio'] },
  { key: 'notices', kind: 'notices', types: ['live'] },
  { key: 'archive_enabled', kind: 'bool', types: ['live', 'created'] },
  { key: 'archive_days', kind: 'number', types: ['live', 'created'], min: 1, max: 30 },
  { key: 'archive_node_id', kind: 'node', types: ['live', 'created'] },
  { key: 'fast_detection', kind: 'bool', types: S },
  { key: 'priority_backup', kind: 'bool', types: S },
  { key: 'hot_standby', kind: 'bool', types: S },
  { key: 'rating', kind: 'number', types: ['movie', 'series', 'episode'], min: 0, max: 10, step: 0.1 },
  { key: 'year', kind: 'number', types: ['movie', 'series'], min: 1880, max: 2200 },
  { key: 'container', kind: 'text', types: ['movie', 'episode'] },
  { key: 'is_adult', kind: 'bool', types: [...S, 'movie', 'series'] },
  { key: 'custom_sid', kind: 'text', types: S },
  { key: 'epg', kind: 'epg', types: S },
]
const shown = computed(() => fields.filter((f) => f.types.includes(type.value)))

const change = reactive<Record<string, boolean>>({})
const values = reactive<Record<string, string | number | boolean>>({})
const lists = reactive<Record<string, ListOp>>({ bouquets: { op: 'add', ids: [] }, nodes: { op: 'add', ids: [] } })
const restart = ref(false)
const schedule = ref<ScheduledRestart | null>(null)
const notices = ref<NoticeChoices>({})
function reset() {
  for (const k of Object.keys(change)) change[k] = false
  Object.assign(values, { enabled: true, on_demand: true, idle_timeout_s: 60, mode: 'ffmpeg', dash_output: 'off', ffmpeg_version: NONE, archive_enabled: true, archive_days: 7,
    archive_node_id: '', fast_detection: true, priority_backup: true, hot_standby: true, rating: 7, year: new Date().getFullYear(), container: 'mp4', category_id: '', is_adult: true, custom_sid: '' })
  lists.bouquets = { op: 'add', ids: [] }
  lists.nodes = { op: 'add', ids: [] }
  restart.value = false
  schedule.value = null
  notices.value = {}
}
reset()
watch(type, reset)
// ?field=bouquets (M3U import result): open with that field ticked. No item filter in the query yet.
if (typeof route.query.field === 'string') change[route.query.field] = true

const catKind = computed<CategoryKind>(() => (stream.value ? (type.value === 'radio' ? 'radio' : 'live') : type.value === 'series' ? 'series' : 'movie'))
const cats = useQuery({ queryKey: ['tools', 'cats', catKind], queryFn: () => categoriesApi.all(catKind.value) })
const bouquets = useQuery({ queryKey: ['tools', 'bouquets'], queryFn: () => bouquetsApi.all() })
const ffmpeg = useQuery({ queryKey: ['tools', 'ffmpeg'], queryFn: systemApi.ffmpeg, enabled: stream })
const nodes = useQuery({ queryKey: ['tools', 'nodes'], queryFn: () => nodesApi.all(), enabled: stream })
// Guide: map from a pattern in one source, auto-match by name (POST /epg/mapping/auto), or clear.
const epg = reactive({ how: 'pattern', source: '', pattern: '{name}' })
const epgSources = useQuery({ queryKey: ['tools', 'epg-sources'], queryFn: () => epgApi.sources.list({ per_page: 500 }).then((r) => r.data), enabled: stream })
const epgAuto = computed(() => stream.value && change.epg && epg.how === 'auto')
const epgReady = computed(() => !change.epg || epg.how === 'clear' || (epg.source !== '' && (epg.how === 'auto' || epg.pattern.trim() !== '')))

function toggle(list: ListOp, id: number, on: boolean) {
  list.ids = on ? [...list.ids, id] : list.ids.filter((x) => x !== id)
}

const params = computed(() => {
  const p: Record<string, unknown> = {}
  for (const f of shown.value) {
    if (!change[f.key]) continue
    if (f.kind === 'list') p[f.key] = { ...lists[f.key] }
    else if (f.kind === 'category' || f.kind === 'node') p[f.key] = values[f.key] === '' ? null : Number(values[f.key])
    else if (f.kind === 'restart') p[f.key] = schedule.value
    else if (f.kind === 'notices') {
      if (Object.keys(notices.value).length) p[f.key] = notices.value
    }
    else if (f.kind === 'number') p[f.key] = Number(values[f.key])
    else if (f.kind === 'epg') {
      if (epg.how === 'clear') p.epg_channel_id = null
      else if (epg.how === 'pattern') p.epg = { source_id: Number(epg.source), pattern: epg.pattern.trim() }
    }
    else p[f.key] = values[f.key] === NONE ? '' : values[f.key]
  }
  if (stream.value && restart.value) p.restart = true
  return p
})
const sent = computed(() => Object.keys(params.value).filter((k) => k !== 'restart'))
const changed = computed(() => (epgAuto.value ? [...sent.value, 'epg'] : sent.value).map((k) => (k === 'epg_channel_id' ? 'epg' : k)))
const needsRestart = computed(() => changed.value.includes('mode') || changed.value.includes('dash_output') || changed.value.includes('ffmpeg_version'))

const progress = ref<{ done: number; total: number; result?: BulkResult } | null>(null)
const progressOpen = computed({ get: () => progress.value !== null, set: (v) => !v && progress.value?.result && (progress.value = null) })

async function apply() {
  const ids = [...selected.value]
  const ok = await confirm({
    title: t('tools.edit.confirmTitle', { count: fmt.number(ids.length) }, ids.length),
    description: t('tools.edit.confirmBody', { fields: changed.value.map((k) => t(`tools.edit.field.${k}`)).join(', ') }),
    confirmText: t('tools.edit.apply'),
  })
  if (!ok) return
  progress.value = { done: 0, total: ids.length }
  try {
    let result: BulkResult = { succeeded: [], failed: [] }
    if (sent.value.length)
      result = await inChunks(ids, 500, (chunk) => toolsApi.edit(type.value, chunk, params.value), (n) => (progress.value!.done = n))
    if (epgAuto.value) {
      let applied = 0
      for (let i = 0; i < ids.length; i += 5000) {
        applied += (await epgApi.auto({ stream_ids: ids.slice(i, i + 5000), apply: true, source_id: Number(epg.source) })).applied
        progress.value.done = Math.min(ids.length, i + 5000)
      }
      toast.success(t('tools.edit.epgMatched', { count: fmt.number(applied) }, applied))
      if (!sent.value.length) result = { succeeded: [], failed: [] }
    }
    progress.value = { done: ids.length, total: ids.length, result }
    void qc.invalidateQueries({ queryKey: ['tools', 'items'] })
  } catch (e) {
    progress.value = null
    toastError(e)
  }
}

async function tmdb() {
  try {
    const r = await tmdbApi.refreshMany(type.value === 'series' ? 'series' : 'movie', selected.value.slice(0, 5000))
    toast.success(t('tools.edit.tmdbQueued', { count: r.queued }, r.queued))
  } catch (e) {
    toastError(e)
  }
}

const listSearch = reactive<Record<string, string>>({})
/** Case and accent blind "contains", for the bouquet and server lists. */
const fold = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
const matches = (name: string | null | undefined, q = '') => fold(name ?? '').includes(fold(q.trim()))
const inputCls =
  'h-10 w-full rounded-lg border border-input bg-card px-3 text-base outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 md:h-8 md:text-sm dark:bg-input/30'
</script>

<template>
  <PageHeader pinned :title="t('nav.massEdit')" :description="t('tools.edit.subtitle')">
    <template #actions>
      <Button v-if="type === 'movie' || type === 'series'" variant="outline" :disabled="!selected.length" @click="tmdb"><RefreshCw /> {{ t('tools.edit.tmdb') }}</Button>
      <Button :disabled="!selected.length || !changed.length || !epgReady" @click="apply">
        <PencilLine /> {{ t('tools.edit.applyTo', { count: fmt.number(selected.length) }, selected.length) }}
      </Button>
    </template>
  </PageHeader>
  <Tabs :model-value="type" @update:model-value="(v) => (type = v as EditType)">
    <TabsList class="mb-4 h-10 w-full justify-start overflow-x-auto overflow-y-hidden sm:w-auto">
      <TabsTrigger v-for="k in tabs" :key="k" :value="k" class="px-3">{{ t(`tools.types.${k}`) }}</TabsTrigger>
    </TabsList>
  </Tabs>
  <div class="grid gap-6 xl:grid-cols-[minmax(0,1fr)_24rem]">
    <div class="min-w-0"><ItemPicker v-model:selected="selected" :type="type" /></div>
    <Card class="h-fit">
      <CardHeader><CardTitle class="text-base">{{ t('tools.edit.fields') }}</CardTitle></CardHeader>
      <CardContent class="flex flex-col gap-4">
        <p class="text-sm text-muted-foreground">{{ t('tools.edit.fieldsHint') }}</p>
        <div v-for="f in shown" :key="f.key" class="flex flex-col gap-2 border-b pb-3 last:border-0">
          <label class="flex items-center gap-2 text-sm font-medium">
            <Checkbox :model-value="change[f.key] ?? false" @update:model-value="(v) => (change[f.key] = v === true)" />
            {{ t(`tools.edit.field.${f.key}`) }}
            <span class="ml-auto text-xs font-normal text-muted-foreground">{{ t('tools.edit.change') }}</span>
          </label>
          <fieldset v-if="change[f.key]" class="flex flex-col gap-2 pl-6" :aria-label="t(`tools.edit.field.${f.key}`)">
            <Switch v-if="f.kind === 'bool'" :model-value="Boolean(values[f.key])" :aria-label="t(`tools.edit.field.${f.key}`)" @update:model-value="(v) => (values[f.key] = v)" />
            <ScheduledRestartField v-else-if="f.kind === 'restart'" v-model="schedule" />
            <NoticePicker v-else-if="f.kind === 'notices'" v-model="notices" mode="bulk" />
            <input
              v-else-if="f.kind === 'number'"
              v-model.number="values[f.key]"
              type="number"
              :min="f.min"
              :max="f.max"
              :step="f.step ?? 1"
              :aria-label="t(`tools.edit.field.${f.key}`)"
              :class="inputCls"
            />
            <input
              v-else-if="f.kind === 'text'"
              v-model="values[f.key]"
              :aria-label="t(`tools.edit.field.${f.key}`)"
              :maxlength="f.key === 'container' ? 5 : 128"
              :class="[inputCls, 'font-mono']"
            />
            <template v-else-if="f.kind === 'epg'">
              <div class="flex flex-wrap gap-1" role="radiogroup" :aria-label="t('tools.edit.field.epg')">
                <Button
                  v-for="how in ['pattern', 'auto', 'clear'] as const"
                  :key="how"
                  size="sm"
                  role="radio"
                  :aria-checked="epg.how === how"
                  :variant="epg.how === how ? 'default' : 'outline'"
                  @click="epg.how = how"
                >
                  {{ t(`tools.edit.epg.${how}`) }}
                </Button>
              </div>
              <FilterSelect
v-if="epg.how !== 'clear'" v-model="epg.source" block required :label="t('tools.edit.epg.source')" :all-label="'…'"
                :options="(epgSources.data.value ?? []).map((s) => ({ value: String(s.id), label: s.name }))" />
              <label v-if="epg.how === 'pattern'" class="flex flex-col gap-1 text-sm">
                {{ t('tools.edit.epg.patternLabel') }}
                <input v-model="epg.pattern" maxlength="255" spellcheck="false" :class="[inputCls, 'font-mono']" />
              </label>
              <p class="text-xs text-muted-foreground">{{ t(`tools.edit.epg.${epg.how}Hint`) }}</p>
            </template>
            <Select v-else-if="f.kind === 'select'" :model-value="String(values[f.key])" @update:model-value="(v) => (values[f.key] = String(v))">
              <SelectTrigger class="w-full" :aria-label="t(`tools.edit.field.${f.key}`)"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem v-for="o in f.options" :key="o" :value="o">{{ t(`tools.edit.opt.${o}`) }}</SelectItem>
                <template v-if="f.key === 'ffmpeg_version'">
                  <SelectItem v-for="v in (ffmpeg.data.value?.builds ?? []).flatMap((b) => b.version ?? [])" :key="v" :value="v">FFmpeg {{ v }}</SelectItem>
                </template>
              </SelectContent>
            </Select>
            <p v-if="f.key === 'ffmpeg_version'" class="text-xs text-muted-foreground">{{ t('content.advanced.ffmpegHint') }}</p>
            <FilterSelect
              v-else-if="f.kind === 'category' || f.kind === 'node'"
              :model-value="String(values[f.key] ?? '')"
              block
              :label="t(`tools.edit.field.${f.key}`)"
              :all-label="t('tools.edit.none')"
              :options="(f.kind === 'category' ? cats.data.value : nodes.data.value)?.map((o) => ({ value: String(o.id), label: o.name ?? String(o.id) })) ?? []"
              @update:model-value="(v) => (values[f.key] = v)"
            />
            <template v-else-if="f.kind === 'list'">
              <div class="flex gap-1" role="radiogroup" :aria-label="t('tools.edit.how')">
                <Button
                  v-for="op in ['add', 'remove', 'replace'] as const"
                  :key="op"
                  size="sm"
                  role="radio"
                  :aria-checked="lists[f.key]!.op === op"
                  :variant="lists[f.key]!.op === op ? 'default' : 'outline'"
                  @click="lists[f.key]!.op = op"
                >
                  {{ t(`tools.edit.op.${op}`) }}
                </Button>
              </div>
              <input v-model="listSearch[f.key]" type="search" :placeholder="t('content.filters.search')" :aria-label="t('content.filters.search')" :class="inputCls" />
              <div class="flex max-h-48 flex-col gap-1 overflow-y-auto rounded-lg border p-2">
                <label v-for="o in ((f.key === 'nodes' ? nodes.data.value : bouquets.data.value) ?? []).filter((o) => matches(o.name, listSearch[f.key]))" :key="o.id" class="flex items-center gap-2 text-sm">
                  <Checkbox :model-value="lists[f.key]!.ids.includes(o.id)" @update:model-value="(v) => toggle(lists[f.key]!, o.id, v === true)" />
                  {{ o.name }}
                </label>
              </div>
            </template>
          </fieldset>
        </div>
        <label v-if="stream" class="flex items-start gap-2 text-sm">
          <Checkbox :model-value="restart" class="mt-0.5" :disabled="!needsRestart" @update:model-value="(v) => (restart = v === true)" />
          <span>
            <span class="font-medium">{{ t('tools.edit.restart') }}</span><br />
            <span class="text-muted-foreground">{{ t('tools.edit.restartHint') }}</span>
          </span>
        </label>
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
