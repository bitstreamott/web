<script setup lang="ts">
import { ArrowLeft, ArrowRight, ChevronRight, CircleCheck, FileUp, Link2, LoaderCircle, Play, TriangleAlert, X } from '@lucide/vue'
import { useMutation, useQuery, useQueryClient } from '@tanstack/vue-query'
import { computed, reactive, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { RouterLink, useRoute } from 'vue-router'
import { ApiError } from '@/api/client'
import { toast } from 'vue-sonner'
import { importsApi } from '@/api/content'
import type { CategoryKind, Job, M3uImportRequest, StreamMode } from '@/api/types'
import EntityPicker from '@/components/common/EntityPicker.vue'
import PageHeader from '@/components/common/PageHeader.vue'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import { Progress } from '@/components/ui/progress'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Switch } from '@/components/ui/switch'
import { confirm } from '@/composables/useConfirm'
import { useFormat } from '@/composables/useFormat'
import { useAuthStore } from '@/stores/auth'
import { QK, useAccountCreate, useBouquets, useCategories, useCategoryCreate, useNodes, useSourceAccounts } from '../shared/lib'
import { Skeleton } from '@/components/ui/skeleton'

/**
 * M3U import in four steps: source, options, preview (dry run), run. Both runs are background
 * jobs, polled with GET /imports/{id} until they finish.
 */
const { t, te } = useI18n()
const fmt = useFormat()
const route = useRoute()
const qc = useQueryClient()

const STEPS = ['source', 'options', 'preview', 'run'] as const
const step = ref<(typeof STEPS)[number]>('source')
const stepIndex = computed(() => STEPS.indexOf(step.value))

const ALL_KINDS: CategoryKind[] = ['live', 'movie', 'series', 'radio']
const initialKind = ALL_KINDS.includes(route.query.kind as CategoryKind) ? (route.query.kind as CategoryKind) : null
// Opened from Movies or Series: only movies and series, nothing about channels.
const vodOnly = initialKind === 'movie' || initialKind === 'series'
const KINDS: CategoryKind[] = vodOnly ? ['movie', 'series'] : ALL_KINDS
interface ImportForm {
  via: 'url' | 'file'
  url: string
  content: string
  fileName: string
  kinds: CategoryKind[]
  create_categories: boolean
  mode: StreamMode
  node_ids: number[]
  bouquet_ids: number[]
  account_id: string
  match_existing: NonNullable<M3uImportRequest['match_existing']>
  keep: 'all' | 'first'
  max_sources: number | string
  probe: boolean
  match_tvg_id: boolean
  use_api: boolean
}
const form = reactive<ImportForm>({
  via: 'url',
  url: '',
  content: '',
  fileName: '',
  kinds: initialKind ? [initialKind] : (['live'] as CategoryKind[]),
  create_categories: true,
  mode: 'ffmpeg',
  node_ids: [] as number[],
  bouquet_ids: [] as number[],
  account_id: 'none',
  match_existing: 'skip',
  keep: 'all',
  max_sources: 2,
  probe: false,
  match_tvg_id: false,
  use_api: true,
})
const maxSources = computed(() => (form.keep === 'all' ? 0 : Math.min(50, Math.max(1, Math.trunc(Number(form.max_sources)) || 1))))
const categoryMap = reactive<Record<string, string>>({})
const sourceError = ref('')

const nodes = useNodes()
const bouquets = useBouquets()
const accounts = useSourceAccounts()
const allCats = useCategories(computed(() => undefined))
const newCategory = Object.fromEntries(ALL_KINDS.map((k) => [k, useCategoryCreate(k)])) as Record<CategoryKind, ReturnType<typeof useCategoryCreate>>
const auth = useAuthStore()
const accountMax = ref<number | string>(0)
const newAccount = useAccountCreate(accountMax)
const accountOptions = computed(() => [
  { value: 'none', label: t('content.sources.noAccount') },
  ...(accounts.data.value ?? []).map((a) => ({ value: String(a.id), label: a.name })),
])

async function onFile(e: Event) {
  const file = (e.target as HTMLInputElement).files?.[0]
  if (!file) return
  form.fileName = file.name
  form.content = await file.text()
  sourceError.value = ''
}
function toOptions() {
  sourceError.value = ''
  if (form.via === 'url' && !/^https?:\/\/\S+$/i.test(form.url.trim())) sourceError.value = t('content.import.badUrl')
  else if (form.via === 'file' && !/^(#EXTM3U|#EXTINF:)/m.test(form.content.slice(0, 64 << 10))) sourceError.value = t('content.import.badFile')
  else if (!form.kinds.length) sourceError.value = t('content.import.pickKind')
  if (!sourceError.value) step.value = 'options'
}
const toggle = (arr: number[] | CategoryKind[], v: never, on: boolean) => {
  const a = arr as unknown[]
  const i = a.indexOf(v)
  if (on && i < 0) a.push(v)
  if (!on && i >= 0) a.splice(i, 1)
}

function request(dry: boolean): M3uImportRequest {
  const map = Object.fromEntries(Object.entries(categoryMap).filter(([, v]) => v && v !== 'new').map(([k, v]) => [k, Number(v)]))
  return {
    ...(form.via === 'url' ? { url: form.url.trim() } : { content: form.content }),
    kinds: form.kinds,
    create_categories: form.create_categories,
    category_map: map,
    bouquet_ids: form.bouquet_ids,
    account_id: form.account_id === 'none' ? null : Number(form.account_id),
    mode: form.mode,
    on_demand: true, // the server forces it: imports are always on demand
    node_ids: form.node_ids,
    match_existing: form.match_existing,
    max_sources: maxSources.value,
    probe: form.probe,
    match_tvg_id: form.match_tvg_id,
    use_api: form.use_api,
    dry_run: dry,
  }
}

// Jobs
const previewJobId = ref<number | null>(null)
const runJobId = ref<number | null>(null)
const poll = (idRef: typeof previewJobId) =>
  useQuery({
    queryKey: computed(() => [QK, 'import-job', idRef.value]),
    queryFn: () => importsApi.get(idRef.value!),
    enabled: computed(() => idRef.value != null),
    refetchInterval: (q) => (q.state.data && ['done', 'failed', 'cancelled'].includes(q.state.data.status) ? false : 1500),
  })
const previewJob = poll(previewJobId)
const runJob = poll(runJobId)

const startPreview = useMutation({
  mutationFn: () => importsApi.m3u(request(true)),
  onSuccess: (j) => {
    previewJobId.value = j.id
    step.value = 'preview'
  },
})
const startRun = useMutation({
  mutationFn: () => importsApi.m3u(request(false)),
  onSuccess: (j) => {
    runJobId.value = j.id
    step.value = 'run'
  },
  onError: (e) => {
    // Another import started meanwhile (other tab or user): show that one.
    if (e instanceof ApiError && e.code === 'import_running') void showRunning()
  },
})
const cancel = useMutation({
  mutationFn: (id: number) => importsApi.cancel(id),
  onSuccess: () => toast.info(t('content.import.cancelled')),
})

/** sources: scheme and host of each source in order (never the full URL). */
type PreviewRow = { name: string; kind: string; group: string; action: string; sources?: string[] }
const open = ref(new Set<number>())
const toggleRow = (i: number) => (open.value.has(i) ? open.value.delete(i) : open.value.add(i))
type Result = Record<string, unknown> & { preview?: PreviewRow[]; warnings?: string[] }
const result = (j?: Job) => (j?.result ?? {}) as Result
const preview = computed(() => result(previewJob.data.value).preview ?? [])
const counts = (j?: Job) =>
  Object.entries(result(j)).filter((e): e is [string, number] => typeof e[1] === 'number' && !FLAGS.includes(e[0]))
/** Result keys that are yes/no notes, not counts: shown as a sentence. */
const FLAGS = ['warnings', 'source_api', 'from_preview']
const notes = (j?: Job) => FLAGS.slice(1).filter((k) => result(j)[k] === 1)
const warnings = (j?: Job) => (Array.isArray(result(j).warnings) ? (result(j).warnings as string[]) : [])
const actionFilter = ref('all')
const shownPreview = computed(() => (actionFilter.value === 'all' ? preview.value : preview.value.filter((r) => r.action === actionFilter.value)).slice(0, 300))
const actions = computed(() => [...new Set(preview.value.map((r) => r.action))])
watch(actionFilter, () => open.value.clear())

/** Groups found in the playlist, per kind, for the category mapping table. */
const groups = computed(() => {
  const seen = new Map<string, { group: string; kind: string; count: number }>()
  for (const r of preview.value) {
    if (!r.group) continue
    const g = seen.get(r.group) ?? { group: r.group, kind: r.kind, count: 0 }
    g.count++
    seen.set(r.group, g)
  }
  return [...seen.values()]
})
watch(groups, (gs) => gs.forEach((g) => (categoryMap[g.group] ??= 'new')))
const catsFor = (kind: string) => (allCats.data.value ?? []).filter((c) => c.kind === kind)
const mapOptions = (kind: string) => [
  { value: 'new', label: form.create_categories ? t('content.import.createNew') : t('content.import.noCategory') },
  ...catsFor(kind).map((c) => ({ value: String(c.id), label: c.name })),
]

/** Straight from the options: no preview, every group gets the default category. */
async function runWithoutPreview() {
  if (await confirm({ title: t('content.import.skipPreviewConfirm'), description: t('content.import.skipPreviewBody'), confirmText: t('content.import.runNow') }))
    startRun.mutate()
}

async function run() {
  const n = preview.value.filter((r) => r.action !== 'skip').length
  if (await confirm({ title: t('content.import.confirmRun', { count: n }, n), description: t('content.import.confirmRunBody'), confirmText: t('content.import.runNow') }))
    startRun.mutate()
}
watch(
  () => runJob.data.value?.status,
  (s) => {
    if (s === 'done') {
      toast.success(t('content.import.finished'))
      void qc.invalidateQueries({ queryKey: [QK] })
    }
  },
)
const pct = (j?: Job) => (j?.progress?.total ? Math.round(((j.progress.done ?? 0) / j.progress.total) * 100) : 0)
const running = (j?: Job) => !!j && (j.status === 'queued' || j.status === 'running')

const recent = useQuery({ queryKey: [QK, 'imports'], queryFn: () => importsApi.list({ per_page: 5 }), meta: { silent: true } })
// Only one real import runs at a time. Opening the page while one runs shows its progress,
// so nobody starts a second one by mistake.
const isRunningImport = (j: Job) => j.kind === 'm3u' && !j.dry_run && (j.status === 'queued' || j.status === 'running')
async function showRunning() {
  const r = await recent.refetch()
  const j = r.data?.data.find(isRunningImport)
  if (j) {
    runJobId.value = j.id
    step.value = 'run'
  }
}
let checked = false
watch(
  () => recent.data.value,
  (d) => {
    if (!d || checked) return
    checked = true
    const j = d.data.find(isRunningImport)
    if (j && runJobId.value == null) {
      runJobId.value = j.id
      step.value = 'run'
    }
  },
  { immediate: true },
)
function restart() {
  step.value = 'source'
  previewJobId.value = runJobId.value = null
}
const modes: StreamMode[] = ['ffmpeg', 'llod_ffmpeg', 'llod', 'direct']
// Wording about channels only when channels are being imported.
const hasChannels = computed(() => form.kinds.includes('live') || form.kinds.includes('radio'))
const hasVod = computed(() => form.kinds.includes('movie') || form.kinds.includes('series'))
const servers = computed(() => (nodes.data.value ?? []).filter((n) => n.role !== 'proxy'))
const backTo = vodOnly ? `/${initialKind === 'movie' ? 'movies' : 'series'}` : '/streams'
const backLabel = computed(() => (vodOnly ? t(initialKind === 'movie' ? 'content.vod.backMovies' : 'content.import.backSeries') : t('content.streams.back')))
// After the run: open the list of what was imported.
const openTo = computed(() => (hasChannels.value ? '/streams' : form.kinds.includes('movie') ? '/movies' : '/series'))
const openLabel = computed(() =>
  hasChannels.value ? t('content.import.openStreams') : t(form.kinds.includes('movie') ? 'content.import.openMovies' : 'content.import.openSeries'),
)
const kindLabel = (k: string) => t(`content.kinds.${k}`)
// Known job stages get a sentence; anything else shows the generic text.
const stageLabel = (s?: string) => (s === 'reading_series' || s === 'importing' ? t(`content.import.stage.${s}`) : t('content.import.working'))
</script>

<template>
  <RouterLink :to="backTo" class="mb-3 inline-flex items-center gap-1.5 rounded-md text-sm text-muted-foreground hover:text-foreground"><ArrowLeft class="size-4" aria-hidden="true" /> {{ backLabel }}</RouterLink>
  <PageHeader :title="vodOnly ? t('content.import.titleVod') : t('content.import.title')" :description="vodOnly ? t('content.import.subtitleVod') : t('content.import.subtitle')" />

  <ol class="mb-6 flex flex-wrap gap-2 text-sm" :aria-label="t('content.import.steps')">
    <li
      v-for="(s, i) in STEPS"
      :key="s"
      :aria-current="step === s ? 'step' : undefined"
      :class="['inline-flex items-center gap-2 rounded-full border px-3 py-1', step === s ? 'border-primary bg-accent font-medium' : i < stepIndex ? 'text-foreground' : 'text-muted-foreground']"
    >
      <CircleCheck v-if="i < stepIndex" class="size-4 text-success" aria-hidden="true" />
      <span v-else class="tabular">{{ i + 1 }}</span>
      {{ t(`content.import.step.${s}`) }}
    </li>
  </ol>

  <div class="max-w-4xl">
    <!-- 1. Source -->
    <section v-if="step === 'source'" class="flex flex-col gap-5 rounded-xl border bg-card p-4 sm:p-6" aria-labelledby="st-source">
      <h2 id="st-source" class="text-base font-semibold">{{ t('content.import.step.source') }}</h2>
      <div role="radiogroup" :aria-label="t('content.import.where')" class="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <label :class="['flex cursor-pointer items-start gap-3 rounded-lg border p-4 has-focus-visible:ring-3 has-focus-visible:ring-ring/50', form.via === 'url' && 'border-primary bg-accent/50']">
          <input v-model="form.via" type="radio" value="url" class="mt-1 size-4 accent-primary" />
          <span><span class="flex items-center gap-1.5 font-medium"><Link2 class="size-4" aria-hidden="true" />{{ t('content.import.fromUrl') }}</span><span class="text-[13px] text-muted-foreground">{{ t('content.import.fromUrlHint') }}</span></span>
        </label>
        <label :class="['flex cursor-pointer items-start gap-3 rounded-lg border p-4 has-focus-visible:ring-3 has-focus-visible:ring-ring/50', form.via === 'file' && 'border-primary bg-accent/50']">
          <input v-model="form.via" type="radio" value="file" class="mt-1 size-4 accent-primary" />
          <span><span class="flex items-center gap-1.5 font-medium"><FileUp class="size-4" aria-hidden="true" />{{ t('content.import.fromFile') }}</span><span class="text-[13px] text-muted-foreground">{{ t('content.import.fromFileHint') }}</span></span>
        </label>
      </div>
      <div v-if="form.via === 'url'" class="flex flex-col gap-1.5">
        <label for="m3u-url" class="text-sm font-medium">{{ t('content.import.url') }}</label>
        <input id="m3u-url" v-model="form.url" inputmode="url" autocapitalize="off" spellcheck="false" :placeholder="t('content.ph.m3u')" class="h-11 rounded-lg border border-input bg-card px-3 text-base outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 md:h-9 md:text-sm dark:bg-input/30" :aria-invalid="!!sourceError || undefined" aria-describedby="src-err" />
      </div>
      <div v-else class="flex flex-col gap-1.5">
        <label for="m3u-file" class="text-sm font-medium">{{ t('content.import.file') }}</label>
        <input id="m3u-file" type="file" accept=".m3u,.m3u8,audio/x-mpegurl,text/plain" class="text-sm file:mr-3 file:h-9 file:rounded-lg file:border file:bg-card file:px-3 file:text-sm" aria-describedby="src-err" @change="onFile" />
        <p v-if="form.fileName" class="text-[13px] text-muted-foreground">{{ t('content.import.fileLoaded', { name: form.fileName, lines: fmt.number(form.content.split('\n').length) }) }}</p>
      </div>
      <fieldset>
        <legend class="mb-2 text-sm font-medium">{{ t('content.import.what') }}</legend>
        <div class="flex flex-wrap gap-4">
          <label v-for="k in KINDS" :key="k" class="flex min-h-10 items-center gap-2 text-sm">
            <Checkbox :model-value="form.kinds.includes(k)" @update:model-value="(v) => toggle(form.kinds, k as never, v === true)" /> {{ kindLabel(k) }}
          </label>
        </div>
        <p class="mt-1 text-[13px] text-muted-foreground">{{ t('content.import.whatHint') }}</p>
      </fieldset>
      <p id="src-err" class="text-[13px] font-medium text-destructive" role="alert">{{ sourceError }}</p>
      <div class="flex justify-end"><Button size="lg" @click="toOptions">{{ t('common.continue') }} <ArrowRight /></Button></div>
    </section>

    <!-- 2. Options -->
    <section v-else-if="step === 'options'" class="flex flex-col gap-5 rounded-xl border bg-card p-4 sm:p-6" aria-labelledby="st-options">
      <h2 id="st-options" class="text-base font-semibold">{{ t('content.import.step.options') }}</h2>
      <label class="flex items-start justify-between gap-4">
        <span><span class="block text-sm font-medium">{{ t('content.import.createCategories') }}</span><span class="block text-[13px] text-muted-foreground">{{ t('content.import.createCategoriesHint') }}</span></span>
        <Switch v-model="form.create_categories" />
      </label>
      <div v-if="form.kinds.includes('live') || form.kinds.includes('radio')" class="grid grid-cols-1 gap-5 sm:grid-cols-2">
        <div class="flex flex-col gap-1.5">
          <span id="lbl-mode" class="text-sm font-medium">{{ t('content.fields.mode') }}</span>
          <Select v-model="form.mode">
            <SelectTrigger class="h-11 w-full md:h-9" aria-labelledby="lbl-mode"><SelectValue /></SelectTrigger>
            <SelectContent><SelectItem v-for="m in modes" :key="m" :value="m">{{ t(`content.mode.${m}.name`) }}</SelectItem></SelectContent>
          </Select>
          <p class="text-[13px] text-muted-foreground">{{ t(`content.mode.${form.mode}.hint`) }}</p>
        </div>
      </div>
      <div class="flex flex-col gap-1.5">
        <span id="lbl-match" class="text-sm font-medium">{{ hasChannels ? t('content.import.match') : t('content.import.matchVod') }}</span>
        <Select v-model="form.match_existing">
          <SelectTrigger class="h-11 w-full md:h-9" aria-labelledby="lbl-match"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="skip">{{ t('content.import.matchSkip') }}</SelectItem>
            <SelectItem value="update_sources">{{ t('content.import.matchUpdate') }}</SelectItem>
            <SelectItem v-if="hasChannels" value="add_source">{{ t('content.import.matchAdd') }}</SelectItem>
          </SelectContent>
        </Select>
      </div>
      <label v-if="form.via === 'url'" class="flex items-start justify-between gap-4">
        <span><span class="block text-sm font-medium">{{ t('content.import.useApi') }}</span><span class="block text-[13px] text-muted-foreground">{{ t('content.import.useApiHint') }}</span></span>
        <Switch v-model="form.use_api" />
      </label>
      <label v-if="form.kinds.includes('live') || form.kinds.includes('radio')" class="flex items-start justify-between gap-4">
        <span><span class="block text-sm font-medium">{{ t('content.import.matchTvg') }}</span><span class="block text-[13px] text-muted-foreground">{{ t('content.import.matchTvgHint') }}</span></span>
        <Switch v-model="form.match_tvg_id" />
      </label>
      <fieldset v-if="form.kinds.includes('live') || form.kinds.includes('radio')" class="flex flex-col gap-1.5">
        <legend class="mb-1.5 text-sm font-medium">{{ t('content.import.keep') }}</legend>
        <div class="flex flex-wrap items-center gap-3">
          <Select v-model="form.keep">
            <SelectTrigger class="h-11 w-full sm:w-56 md:h-9" :aria-label="t('content.import.keep')"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">{{ t('content.import.keepAll') }}</SelectItem>
              <SelectItem value="first">{{ t('content.import.keepFirst') }}</SelectItem>
            </SelectContent>
          </Select>
          <Input v-if="form.keep === 'first'" v-model="form.max_sources" type="number" min="1" max="50" inputmode="numeric" class="h-11 w-24 md:h-9" :aria-label="t('content.import.keepN')" />
        </div>
        <p class="text-[13px] text-muted-foreground">{{ t('content.import.keepHint') }}</p>
      </fieldset>
      <label v-if="form.kinds.includes('live') || form.kinds.includes('radio')" class="flex items-start justify-between gap-4">
        <span><span class="block text-sm font-medium">{{ t('content.import.probe') }}</span><span class="block text-[13px] text-muted-foreground">{{ t('content.import.probeHint') }}</span></span>
        <Switch v-model="form.probe" />
      </label>
      <div class="grid grid-cols-1 gap-5 sm:grid-cols-2">
        <fieldset v-if="servers.length && (form.kinds.includes('live') || hasVod)">
          <legend class="mb-1.5 text-sm font-medium">{{ hasChannels ? t('content.import.nodes') : t('content.import.nodesVod') }}</legend>
          <p v-if="hasVod" class="mb-1 text-[13px] text-muted-foreground">{{ t('content.import.nodesVodHint') }}</p>
          <label v-for="n in servers" :key="n.id" class="flex min-h-10 items-center gap-2 text-sm">
            <Checkbox :model-value="form.node_ids.includes(n.id)" @update:model-value="(v) => toggle(form.node_ids, n.id as never, v === true)" /> {{ n.name || n.hostname }}
          </label>
        </fieldset>
        <fieldset v-if="bouquets.data.value?.length">
          <legend class="mb-1.5 text-sm font-medium">{{ t('content.import.bouquets') }}</legend>
          <label v-for="b in bouquets.data.value" :key="b.id" class="flex min-h-10 items-center gap-2 text-sm">
            <Checkbox :model-value="form.bouquet_ids.includes(b.id)" @update:model-value="(v) => toggle(form.bouquet_ids, b.id as never, v === true)" /> {{ b.name }}
          </label>
        </fieldset>
      </div>
      <p v-if="!form.bouquet_ids.length" class="flex items-start gap-2 rounded-lg border border-warning/40 bg-warning/10 p-3 text-sm" role="status">
        <TriangleAlert class="mt-0.5 size-4 shrink-0" aria-hidden="true" /> {{ t(hasChannels ? 'content.import.noBouquet' : 'content.import.noBouquetItems') }}
      </p>
      <div v-if="accounts.data.value?.length || auth.can(newAccount.permission)" class="flex flex-col gap-1.5">
        <label for="m3u-account" class="text-sm font-medium">{{ t('content.sources.account') }}</label>
        <EntityPicker id="m3u-account" v-model="form.account_id" :options="accountOptions" :create="newAccount" described-by="m3u-account-hint">
          <template #create-fields>
            <div class="flex flex-col gap-1.5">
              <label for="m3u-account-max" class="text-sm font-medium">{{ t('content.sources.maxConnections') }}</label>
              <Input id="m3u-account-max" v-model="accountMax" type="number" min="0" inputmode="numeric" class="h-11 md:h-9" aria-describedby="m3u-account-max-hint" />
              <p id="m3u-account-max-hint" class="text-[13px] text-muted-foreground">{{ t('content.sources.maxConnectionsHint') }}</p>
            </div>
          </template>
        </EntityPicker>
        <p id="m3u-account-hint" class="text-[13px] text-muted-foreground">{{ t('content.sources.accountHint') }}</p>
      </div>
      <div class="flex justify-between gap-2">
        <Button variant="outline" size="lg" @click="step = 'source'"><ArrowLeft /> {{ t('common.back') }}</Button>
        <div class="flex flex-wrap justify-end gap-2">
          <Button variant="outline" size="lg" :disabled="startRun.isPending.value || startPreview.isPending.value" @click="runWithoutPreview">
            <Play /> {{ t('content.import.skipPreview') }}
          </Button>
          <Button size="lg" :disabled="startPreview.isPending.value" @click="startPreview.mutate()">
            <LoaderCircle v-if="startPreview.isPending.value" class="animate-spin" /> {{ t('content.import.preview') }} <ArrowRight />
          </Button>
        </div>
      </div>
    </section>

    <!-- 3. Preview -->
    <section v-else-if="step === 'preview'" class="flex flex-col gap-5 rounded-xl border bg-card p-4 sm:p-6" aria-labelledby="st-preview" :aria-busy="running(previewJob.data.value)">
      <h2 id="st-preview" class="text-base font-semibold">{{ t('content.import.step.preview') }}</h2>
      <div v-if="!previewJob.data.value || running(previewJob.data.value)" class="flex flex-col gap-2" aria-live="polite">
        <p class="text-sm">{{ t('content.import.reading') }}</p>
        <Progress :model-value="pct(previewJob.data.value)" :aria-label="t('content.import.progress')" />
        <!-- Shape of the counts that come next, so the step does not jump when they arrive. -->
        <div class="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4" aria-hidden="true">
          <div v-for="i in 4" :key="i" class="rounded-lg border p-3"><Skeleton class="h-4 w-16" /><Skeleton class="mt-1 h-7 w-12" /></div>
        </div>
      </div>
      <p v-else-if="previewJob.data.value.status === 'failed'" class="flex items-start gap-2 rounded-lg border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive" role="alert">
        <TriangleAlert class="mt-0.5 size-4 shrink-0" aria-hidden="true" /> {{ previewJob.data.value.error || t('errors.unknown') }}
      </p>
      <template v-else>
        <p class="text-sm text-muted-foreground">{{ t('content.import.previewHint') }}</p>
        <dl class="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div v-for="[k, v] in counts(previewJob.data.value)" :key="k" class="rounded-lg border p-3">
            <dt class="text-xs text-muted-foreground">{{ te(`content.import.count.${k}`) ? t(`content.import.count.${k}`) : k }}</dt>
            <dd class="text-xl font-semibold tabular">{{ fmt.number(v) }}</dd>
          </div>
        </dl>
        <p v-for="k in notes(previewJob.data.value)" :key="k" class="text-[13px] text-muted-foreground">{{ t(`content.import.note.${k}`) }}</p>
        <details v-if="warnings(previewJob.data.value).length" class="rounded-lg border border-warning/40 bg-warning/10 p-3 text-sm">
          <summary class="cursor-pointer font-medium">{{ t('content.import.warnings', { count: warnings(previewJob.data.value).length }, warnings(previewJob.data.value).length) }}</summary>
          <ul class="mt-2 list-disc space-y-1 pl-5 font-mono text-xs"><li v-for="(w, i) in warnings(previewJob.data.value)" :key="i">{{ w }}</li></ul>
        </details>

        <div v-if="groups.length">
          <h3 class="mb-1 text-sm font-medium">{{ t('content.import.mapping') }}</h3>
          <p class="mb-2 text-[13px] text-muted-foreground">{{ t('content.import.mappingHint') }}</p>
          <div class="max-h-80 overflow-auto rounded-lg border">
            <table class="w-full text-sm">
              <caption class="sr-only">{{ t('content.import.mapping') }}</caption>
              <thead class="sticky top-0 bg-card"><tr class="border-b text-left text-xs text-muted-foreground"><th scope="col" class="px-3 py-2 font-medium">{{ t('content.import.group') }}</th><th scope="col" class="px-3 py-2 font-medium">{{ t('content.import.items') }}</th><th scope="col" class="px-3 py-2 font-medium">{{ t('content.fields.category') }}</th></tr></thead>
              <tbody>
                <tr v-for="g in groups" :key="g.group" class="border-b last:border-0">
                  <td class="px-3 py-1.5">{{ g.group }} <Badge variant="outline" class="ml-1">{{ kindLabel(g.kind) }}</Badge></td>
                  <td class="px-3 py-1.5 tabular">{{ fmt.number(g.count) }}</td>
                  <td class="px-3 py-1.5">
                    <div class="min-w-48">
                      <EntityPicker
                        v-model="categoryMap[g.group]"
                        :options="mapOptions(g.kind)"
                        :create="newCategory[g.kind as CategoryKind]"
                        :aria-label="t('content.import.categoryFor', { group: g.group })"
                      />
                    </div>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>

        <div>
          <div class="mb-2 flex flex-wrap items-center justify-between gap-2">
            <h3 class="text-sm font-medium">{{ t('content.import.willHappen') }}</h3>
            <Select v-model="actionFilter">
              <SelectTrigger class="h-9 md:h-8" :aria-label="t('content.import.filterAction')"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">{{ t('content.filters.all') }}</SelectItem>
                <SelectItem v-for="a in actions" :key="a" :value="a">{{ t(`content.import.action.${a}`) }}</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div class="max-h-96 overflow-auto rounded-lg border">
            <table class="w-full text-sm">
              <caption class="sr-only">{{ t('content.import.willHappen') }}</caption>
              <thead class="sticky top-0 bg-card"><tr class="border-b text-left text-xs text-muted-foreground"><th scope="col" class="px-3 py-2 font-medium">{{ t('content.fields.name') }}</th><th scope="col" class="px-3 py-2 font-medium">{{ t('content.import.kind') }}</th><th scope="col" class="px-3 py-2 font-medium">{{ t('content.import.group') }}</th><th scope="col" class="px-3 py-2 font-medium">{{ t('content.import.sources') }}</th><th scope="col" class="px-3 py-2 font-medium">{{ t('content.import.result') }}</th></tr></thead>
              <tbody>
                <tr v-if="!shownPreview.length"><td colspan="5" class="px-3 py-8 text-center text-muted-foreground">{{ t('content.import.nothing') }}</td></tr>
                <template v-for="(r, i) in shownPreview" :key="i">
                  <tr :class="['border-b', open.has(i) ? '' : 'last:border-0']">
                    <td class="max-w-72 truncate px-3 py-1.5">{{ r.name }}</td>
                    <td class="px-3 py-1.5">{{ kindLabel(r.kind) }}</td>
                    <td class="max-w-48 truncate px-3 py-1.5 text-muted-foreground">{{ r.group }}</td>
                    <td class="px-3 py-1.5 whitespace-nowrap">
                      <button
                        v-if="r.sources?.length"
                        type="button"
                        class="inline-flex min-h-9 items-center gap-1 rounded-md px-1 text-sm underline-offset-2 hover:underline focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
                        :aria-expanded="open.has(i)"
                        :aria-controls="`src-${i}`"
                        @click="toggleRow(i)"
                      >
                        <ChevronRight :class="['size-4 transition-transform', open.has(i) && 'rotate-90']" aria-hidden="true" />
                        {{ t('content.import.sourceCount', { n: r.sources.length }, r.sources.length) }}
                      </button>
                    </td>
                    <td class="px-3 py-1.5"><Badge :variant="r.action === 'create' ? 'default' : r.action === 'skip' ? 'outline' : 'secondary'">{{ t(`content.import.action.${r.action}`) }}</Badge></td>
                  </tr>
                  <tr v-if="open.has(i) && r.sources" :id="`src-${i}`" class="border-b bg-muted/40 last:border-0">
                    <td colspan="5" class="px-3 py-2">
                      <ol class="sticky left-3 flex w-fit flex-col gap-1 text-[13px]">
                        <li v-for="(s, k) in r.sources" :key="k" class="flex flex-wrap items-center gap-2">
                          <Badge :variant="k === 0 ? 'default' : 'outline'">{{ k === 0 ? t('content.import.primary') : t('content.import.backupN', { n: k }) }}</Badge>
                          <span class="font-mono break-all">{{ s }}</span>
                        </li>
                      </ol>
                    </td>
                  </tr>
                </template>
              </tbody>
            </table>
          </div>
          <p v-if="preview.length > 300" class="mt-1 text-[13px] text-muted-foreground">{{ t('content.import.firstN', { n: 300, total: fmt.number(preview.length) }) }}</p>
        </div>
      </template>
      <div class="flex justify-between gap-2">
        <Button variant="outline" size="lg" @click="step = 'options'"><ArrowLeft /> {{ t('common.back') }}</Button>
        <Button size="lg" :disabled="previewJob.data.value?.status !== 'done' || startRun.isPending.value" @click="run"><Play /> {{ t('content.import.runNow') }}</Button>
      </div>
    </section>

    <!-- 4. Run -->
    <section v-else class="flex flex-col gap-5 rounded-xl border bg-card p-4 sm:p-6" aria-labelledby="st-run">
      <h2 id="st-run" class="text-base font-semibold">{{ t('content.import.step.run') }}</h2>
      <div v-if="!runJob.data.value || running(runJob.data.value)" class="flex flex-col gap-2" aria-live="polite">
        <p class="text-sm">{{ stageLabel(runJob.data.value?.progress?.stage) }}</p>
        <Progress :model-value="pct(runJob.data.value)" :aria-label="t('content.import.progress')" />
        <p class="text-xs text-muted-foreground tabular">
          {{ t('content.import.progressOf', { done: fmt.number(runJob.data.value?.progress?.done ?? 0), total: fmt.number(runJob.data.value?.progress?.total ?? 0) }) }}
        </p>
        <div><Button variant="outline" :disabled="!runJobId || cancel.isPending.value" @click="runJobId && cancel.mutate(runJobId)"><X /> {{ t('content.import.cancel') }}</Button></div>
      </div>
      <template v-else>
        <p v-if="runJob.data.value.status === 'done'" class="flex items-center gap-2 text-sm font-medium text-success" role="status"><CircleCheck class="size-5" aria-hidden="true" /> {{ t('content.import.finished') }}</p>
        <p v-else class="flex items-start gap-2 text-sm text-destructive" role="alert"><TriangleAlert class="mt-0.5 size-4" aria-hidden="true" /> {{ runJob.data.value.error || t(`content.import.jobStatus.${runJob.data.value.status}`) }}</p>
        <dl class="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div v-for="[k, v] in counts(runJob.data.value)" :key="k" class="rounded-lg border p-3">
            <dt class="text-xs text-muted-foreground">{{ te(`content.import.count.${k}`) ? t(`content.import.count.${k}`) : k }}</dt>
            <dd class="text-xl font-semibold tabular">{{ fmt.number(v) }}</dd>
          </div>
        </dl>
        <p v-for="k in notes(runJob.data.value)" :key="k" class="text-[13px] text-muted-foreground">{{ t(`content.import.note.${k}`) }}</p>
        <div v-if="runJob.data.value.status === 'done' && !form.bouquet_ids.length" class="flex flex-col items-start gap-2 rounded-lg border border-warning/40 bg-warning/10 p-3 text-sm" role="status">
          <p class="flex items-start gap-2"><TriangleAlert class="mt-0.5 size-4 shrink-0" aria-hidden="true" /> {{ t(hasChannels ? 'content.import.noBouquet' : 'content.import.noBouquetItems') }}</p>
          <Button v-if="auth.can('tools:write')" variant="outline" size="sm" as-child>
            <RouterLink :to="{ path: '/tools/mass-edit', query: { type: form.kinds.includes('live') ? 'live' : form.kinds[0], field: 'bouquets' } }">{{ t('content.import.addToBouquet') }}</RouterLink>
          </Button>
        </div>
        <div class="flex flex-wrap gap-2">
          <Button as-child><RouterLink :to="openTo">{{ openLabel }}</RouterLink></Button>
          <Button variant="outline" @click="restart">{{ t('content.import.another') }}</Button>
        </div>
      </template>
    </section>

    <section v-if="recent.data.value?.data.length" class="mt-8" aria-labelledby="recent-imports">
      <h2 id="recent-imports" class="mb-2 text-sm font-medium">{{ t('content.import.recent') }}</h2>
      <ul class="divide-y rounded-lg border text-sm">
        <li v-for="j in recent.data.value.data" :key="j.id" class="flex flex-wrap items-center justify-between gap-2 px-3 py-2">
          <span>#{{ j.id }} · {{ fmt.dateTime(j.created_at) }}</span>
          <Badge variant="outline">{{ t(`content.import.jobStatus.${j.status}`) }}</Badge>
        </li>
      </ul>
    </section>
  </div>
</template>
