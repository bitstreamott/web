<script setup lang="ts">
import { Copy, EllipsisVertical, Power, RotateCw, Sparkles, Trash2, TriangleAlert } from '@lucide/vue'
import { useMutation, useQuery, useQueryClient } from '@tanstack/vue-query'
import { useField, useForm } from 'vee-validate'
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { RouterLink, useRoute, useRouter } from 'vue-router'
import { toast } from 'vue-sonner'
import { ApiError } from '@/api/client'
import { createdChannelsApi, epgApi, streamsApi, systemApi } from '@/api/content'
import type { CreatedChannel, ProbeResult, Stream, TreeNode, StreamSource } from '@/api/types'
import StatusBadge from '@/components/common/StatusBadge.vue'
import FormField from '@/components/form/FormField.vue'
import FormInput from '@/components/form/FormInput.vue'
import FormEntityPicker from '@/components/form/FormEntityPicker.vue'
import FormSelect from '@/components/form/FormSelect.vue'
import FormSwitch from '@/components/form/FormSwitch.vue'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Switch } from '@/components/ui/switch'
import FormTextarea from '@/components/form/FormTextarea.vue'
import { Button } from '@/components/ui/button'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { confirm } from '@/composables/useConfirm'
import { useFormat } from '@/composables/useFormat'
import { useServerForm } from '@/composables/useServerForm'
import { zodForm } from '@/lib/zod-form'
import AdultField from '../shared/AdultField.vue'
import EditorSection from '../shared/EditorSection.vue'
import DuplicateDialog from '../shared/DuplicateDialog.vue'
import EditorShell from '../shared/EditorShell.vue'
import ImageField from '../shared/ImageField.vue'
import { QK, healthReason, healthStatus, useCategories, useCategoryCreate, useEditorGuard, useNodes } from '../shared/lib'
import SearchSelect from '../shared/SearchSelect.vue'
import BouquetsField from '../shared/BouquetsField.vue'
import FieldToggle from '../shared/FieldToggle.vue'
import AdaptiveSection from './AdaptiveSection.vue'
import ArchiveSection from './ArchiveSection.vue'
import CreatedItemsEditor from './CreatedItemsEditor.vue'
import FlagsEditor from './FlagsEditor.vue'
import HotStandbyField from './HotStandbyField.vue'
import { NONE, streamSchema, toBody, toForm, type StreamForm } from './form'
import LivePanel from './LivePanel.vue'
import NodesEditor from './NodesEditor.vue'
import NoticePicker from '@/pages/settings/notices/NoticePicker.vue'
import ScheduledRestartField from './ScheduledRestartField.vue'
import SourcesEditor from './SourcesEditor.vue'
import { modText, moduleSlot } from '@/modules/sdk'
import ModuleView from '@/modules/ModuleView.vue'
import ModuleFormFields from '@/modules/ModuleFormFields.vue'

/** Editor for live channels, radios and created channels. The route parent decides which. */
const route = useRoute()
const router = useRouter()
const { t } = useI18n()
const fmt = useFormat()
const qc = useQueryClient()

const kind = computed<'live' | 'radio' | 'created'>(() =>
  route.meta.parent === 'radio' ? 'radio' : route.meta.parent === 'createdChannels' ? 'created' : 'live',
)
const base = computed(() => ({ live: '/streams', radio: '/radio', created: '/created-channels' })[kind.value])
const id = computed(() => (route.params.id === 'new' ? null : Number(route.params.id)))
const words = computed(() => ({ live: 'streams', radio: 'radios', created: 'created' })[kind.value])

const item = useQuery({
  queryKey: computed(() => [QK, 'stream', kind.value, id.value]),
  queryFn: (): Promise<Stream | CreatedChannel> => (kind.value === 'created' ? createdChannelsApi.get(id.value!) : streamsApi.get(id.value!)),
  enabled: computed(() => id.value != null),
})
const dupOpen = ref(false)
const treeQ = useQuery({
  queryKey: computed(() => [QK, 'tree', id.value]),
  queryFn: () => streamsApi.tree(id.value!),
  enabled: computed(() => id.value != null),
  meta: { silent: true },
})
const nodes = useNodes()
const ffmpeg = useQuery({ queryKey: [QK, 'ffmpeg'], queryFn: systemApi.ffmpeg, staleTime: 10_000, meta: { silent: true } })
const catKind = computed(() => (kind.value === 'radio' ? 'radio' : 'live'))
const categories = useCategories(catKind)
const newCategory = useCategoryCreate(catKind)
const categoryOptions = computed(() => [
  { value: NONE, label: t('content.categories.none') },
  ...(categories.data.value ?? []).map((c) => ({ value: String(c.id), label: c.name })),
])

const bouquetsField = ref<{ save: (id: number) => Promise<void> } | null>(null)
const modFields = ref<{ save: (id: number) => Promise<void>; dirty: boolean } | null>(null)
const sourcesEditor = ref<{ saveModules: (id: number, saved: StreamSource[]) => Promise<void>; modulesDirty: boolean } | null>(null)
const { values, errors, meta, resetForm, handleSubmit, setErrors, setFieldValue, isSubmitting } = useForm<StreamForm>({
  validationSchema: computed(() => zodForm(streamSchema(kind.value))),
  // Collapsed source details and sections unmount their fields. Keep their values for the save.
  keepValuesOnUnmount: true,
  initialValues: toForm(),
})

const tree = ref<TreeNode[]>([])
const treeInitial = ref('[]')
const treeDirty = computed(() => JSON.stringify(tree.value) !== treeInitial.value)
function setTreeBaseline(nodes: TreeNode[]) {
  tree.value = nodes.map((n) => ({ node_id: n.node_id, parent_node_id: n.parent_node_id ?? null, may_pull_source: n.may_pull_source !== false, desired_state: n.desired_state ?? 'running', status: n.status }))
  treeInitial.value = JSON.stringify(tree.value)
}

// The servers that pull the source.
const pullers = computed(() =>
  tree.value.filter((n) => n.parent_node_id == null).map((n) => ({ id: n.node_id, name: nodes.data.value?.find((x) => x.id === n.node_id)?.name || `#${n.node_id}` })),
)
// Where sources are tested: a server chosen here that pulls the source, one that is on first.
const testNode = computed(() => {
  const roots = tree.value.filter((n) => n.parent_node_id == null).map((n) => n.node_id)
  return roots.find((id) => nodes.data.value?.find((x) => x.id === id)?.status === 'online') ?? roots[0]
})

// The channel's own ffmpeg: what the servers have, plus a saved one that is gone.
const ffVersion = computed(() => values.ffmpeg_version)
const builds = computed(() => ffmpeg.data.value?.builds ?? [])
const ffOptions = computed(() => {
  const all = builds.value.flatMap((b) => b.version ?? [])
  const cur = ffVersion.value
  if (cur && cur !== NONE && !all.includes(cur)) all.push(cur)
  return [{ value: NONE, label: t('content.advanced.ffmpegServer') }, ...all.map((v) => ({ value: v, label: `FFmpeg ${v}` }))]
})
// Servers of this channel without the chosen version run their newest one.
const ffMissing = computed(() => {
  if (!ffmpeg.data.value || !ffVersion.value || ffVersion.value === NONE) return []
  const has = builds.value.find((b) => b.version === ffVersion.value)?.node_ids ?? []
  return tree.value.filter((n) => !has.includes(n.node_id)).map((n) => nodes.data.value?.find((x) => x.id === n.node_id)?.name || `#${n.node_id}`)
})

// Next restart and how the last one went, for the saved schedule.
const restartSaved = computed(() => {
  const s = item.data.value
  return id.value != null && !!s && 'scheduled_restart' in s && !!s.scheduled_restart
})
const restartQ = useQuery({
  queryKey: computed(() => [QK, 'scheduled-restart', id.value]),
  queryFn: () => streamsApi.get(id.value!).then((s) => s.scheduled_restart_state ?? null),
  enabled: restartSaved,
  refetchInterval: 10_000,
  meta: { silent: true },
})
const restartState = computed(() => {
  const s = restartSaved.value ? restartQ.data.value : null
  if (!s) return null
  const waiting = new Date(s.next_at).getTime() <= Date.now()
  return {
    next: waiting ? t('content.scheduledRestart.waiting') : t(s.tries ? 'content.scheduledRestart.retry' : 'content.scheduledRestart.next', { when: fmt.dateTime(s.next_at) }),
    last: s.last_at && !s.last_error ? t('content.scheduledRestart.last', { when: fmt.dateTime(s.last_at) }) : '',
    failed: s.last_at && s.last_error ? t('content.scheduledRestart.failed', { when: fmt.dateTime(s.last_at), why: t(`content.scheduledRestart.why.${s.last_error}`) }) : '',
  }
})

useServerForm(
  () => item.data.value,
  () => dirty.value,
  (s) => resetForm({ values: toForm(s as Stream & CreatedChannel) }),
  () => id.value,
)
useServerForm(
  () => treeQ.data.value,
  () => treeDirty.value,
  (tr) => setTreeBaseline(tr.nodes),
  () => id.value,
)
// Going from an edit page to "new" (same component) starts clean.
watch(id, (v) => {
  if (v == null) {
    resetForm({ values: toForm() })
    setTreeBaseline([])
  }
})

// New stream and a single server: pick it, or the stream runs nowhere (persona-owner bug 3).
watch(
  [id, () => nodes.data.value],
  ([v, list]) => {
    const usable = (list ?? []).filter((n) => n.status !== 'disabled')
    if (v == null && usable.length === 1 && !tree.value.length) setTreeBaseline([{ node_id: usable[0]!.id, parent_node_id: null, may_pull_source: true, desired_state: 'running' }])
  },
  { immediate: true },
)

const dirty = computed(() => meta.value.dirty || treeDirty.value || !!modFields.value?.dirty || !!sourcesEditor.value?.modulesDirty)
const stream = computed(() => (id.value != null ? (item.data.value) : undefined))

// EPG channel
const epgLabel = ref('')
const epgSources = useQuery({ queryKey: [QK, 'epg-sources'], queryFn: () => epgApi.sources.list({ per_page: 100 }), staleTime: 300_000, meta: { silent: true } })
const sourceName = (sid: number) => epgSources.data.value?.data.find((x) => x.id === sid)?.name
const findEpg = (q: string) =>
  epgApi.channels({ q, per_page: 20 }).then((r) =>
    r.data.map((c) => ({ value: c.id, label: c.display_name, hint: [c.xmltv_id, sourceName(c.epg_source_id)].filter(Boolean).join(' · ') })),
  )
// Which guide the mapping comes from: "globo.br · source: EPG Brasil".
const epgPicked = useQuery({
  queryKey: computed(() => [QK, 'epg-channel', values.epg_channel_id]),
  queryFn: () => epgApi.channels({ id: values.epg_channel_id!, per_page: 1 }).then((r) => r.data[0] ?? null),
  enabled: computed(() => values.epg_channel_id != null),
  staleTime: 300_000,
  meta: { silent: true },
})
const epgOrigin = computed(() => {
  const c = values.epg_channel_id != null ? epgPicked.data.value : null
  if (!c) return t('content.epg.fieldHint')
  const src = sourceName(c.epg_source_id)
  return src ? t('content.epg.origin', { channel: c.xmltv_id || c.display_name, source: src }) : c.xmltv_id || c.display_name
})
const suggest = useMutation({
  mutationFn: () => epgApi.auto({ stream_ids: [id.value!], apply: false }),
  onSuccess: (r) => {
    const s = r.data[0]?.suggestion
    if (s?.epg_channel) {
      setFieldValue('epg_channel_id', s.epg_channel.id)
      epgLabel.value = s.epg_channel.display_name
      toast.success(t('content.epg.suggested', { name: s.epg_channel.display_name }))
    } else toast.info(t('content.epg.noSuggestion'))
  },
})

// Delivery mode: LLOD needs HTTP MPEG-TS sources.
const { value: mode } = useField<StreamForm['mode']>('mode')
const probe = ref<ProbeResult | null>(null)
const llodBlocked = computed(() => {
  if (probe.value && !probe.value.llod_compatible) return t('content.mode.llodProbeNo')
  const bad = values.sources?.some((s) => s.url && (!/^https?:\/\//i.test(s.url) || /\.m3u8(\?|$)/i.test(s.url)))
  return bad ? t('content.mode.llodNotHttp') : ''
})
// Not three exclusive choices: Direct and LLOD are on/off. LLOD only opens an
// on demand channel faster, so it needs on demand and turns off with it.
const { value: onDemand } = useField<boolean>('on_demand')
// LLOD: off, llod_ffmpeg (llod=1, ffmpeg tuned to open fast) or llod (llod=2, no ffmpeg, HTTP TS only).
const isLlod = (m: string | undefined) => m === 'llod' || m === 'llod_ffmpeg'
const llodKind = computed({
  get: () => (isLlod(mode.value) ? mode.value : 'off'),
  set: (v: string) => (mode.value = v === 'off' ? 'ffmpeg' : (v as StreamForm['mode'])),
})
const direct = computed({ get: () => mode.value === 'direct', set: (on: boolean) => (mode.value = on ? 'direct' : 'ffmpeg') })
watch(onDemand, (on) => !on && isLlod(mode.value) && (mode.value = 'ffmpeg'))
const dashOptions = computed(() => (['off', 'on', 'all_qualities'] as const).map((v) => ({ value: v, label: t(`content.dash.output.${v}`) })))
// Sub channels: one per DASH quality, made from the probe (DashChoices).
const subs = useQuery({
  queryKey: computed(() => [QK, 'streams', 'subs', id.value]),
  queryFn: () => streamsApi.list({ parent_id: id.value!, per_page: 50 }).then((r) => r.data),
  enabled: computed(() => id.value != null && kind.value === 'live'),
  meta: { silent: true },
})

const activeSourceId = ref<number | null>(null)
// Same query as LivePanel (shared cache): the header follows the live state instead of the page load.
const liveStats = useQuery({
  queryKey: computed(() => [QK, 'stream-stats', id.value]),
  queryFn: () => streamsApi.stats(id.value!),
  enabled: computed(() => id.value != null && kind.value !== 'created'),
  refetchInterval: 5000,
  meta: { silent: true },
})
const headerStream = computed(() => (stream.value && liveStats.data.value ? { ...stream.value, health: liveStats.data.value.health } : stream.value))


const sections = computed(() =>
  [
    { id: 'basics', label: t('content.editor.basics') },
    kind.value === 'created' ? { id: 'items', label: t('content.editor.items') } : { id: 'sources', label: t('content.editor.sources') },
    kind.value !== 'created' ? { id: 'delivery', label: t('content.editor.delivery') } : null,
    kind.value === 'live' ? { id: 'adaptive', label: t('content.adaptive.title') } : null,
    kind.value === 'created' ? { id: 'ondemand', label: t('content.editor.onDemand') } : null,
    { id: 'servers', label: t('content.editor.servers') },
    kind.value !== 'created' ? { id: 'archive', label: t('content.archive.title') } : null,
    kind.value === 'live' ? { id: 'notices', label: t('notices.channel') } : null,
    { id: 'advanced', label: t('content.editor.advanced') },
  ].filter((s): s is { id: string; label: string } => s !== null),
)
// Sections added by modules (src/modules/sdk.ts, slot detail:stream), only on saved streams.
const moduleSections = computed(() => (id.value != null && kind.value !== 'created' ? moduleSlot('detail:stream') : []))
const allSections = computed(() => [...sections.value, ...moduleSections.value.map((m) => ({ id: m.key, label: modText(m.module, m.def.title) }))])

async function persist(v: StreamForm) {
  const body = toBody(v, kind.value)
  const advancedTree = tree.value.some((n) => n.parent_node_id != null)
  let saved: Stream | CreatedChannel
  if (id.value == null) {
    const withNodes = { ...body, node_ids: advancedTree ? [] : tree.value.map((n) => n.node_id) }
    saved =
      kind.value === 'created'
        ? await createdChannelsApi.create(withNodes as never)
        : kind.value === 'radio'
          ? await streamsApi.createRadio(withNodes)
          : await streamsApi.create(withNodes)
    if (advancedTree) await streamsApi.setTree(saved.id, { nodes: tree.value })
  } else {
    saved = kind.value === 'created' ? await createdChannelsApi.update(id.value, body) : await streamsApi.update(id.value, body)
    if (treeDirty.value) {
      const tr = await streamsApi.setTree(id.value, { stream_id: id.value, nodes: tree.value })
      setTreeBaseline(tr.nodes)
    }
  }
  return saved
}

const restartAfter = ref(false)
const save = handleSubmit(
  async (v) => {
    const isNew = id.value == null
    // A plain save only stores the config: the channel uses it on its next start or restart.
    try {
      const saved = await persist(v)
      await bouquetsField.value?.save(saved.id)
      if (kind.value !== 'created') {
        await modFields.value?.save(saved.id)
        await sourcesEditor.value?.saveModules(saved.id, (saved as Stream).sources ?? [])
      }
      resetForm({ values: toForm(saved as Stream & CreatedChannel) })
      if (isNew) setTreeBaseline(tree.value)
      qc.setQueryData([QK, 'stream', kind.value, saved.id], saved)
      void qc.invalidateQueries({ queryKey: [QK, 'streams'] })
      void qc.invalidateQueries({ queryKey: [QK, 'created'] })
      if (restartAfter.value && !isNew) {
        await streamsApi.restart(saved.id)
        toast.success(t('content.editor.savedRestarted', { name: saved.name }))
      } else toast.success(t(isNew ? 'content.editor.created' : 'content.editor.saved', { name: saved.name }))
      if (isNew) await router.replace(`${base.value}/${saved.id}`)
    } catch (e) {
      if (e instanceof ApiError && e.code === 'validation_failed') {
        const fields = (e.details as { fields?: Record<string, string> } | undefined)?.fields ?? {}
        setErrors(Object.fromEntries(Object.entries(fields).map(([k, m]) => [k, `content.validation.server|${JSON.stringify({ message: m })}`])))
      }
      throw e
    } finally {
      restartAfter.value = false
    }
  },
  () => {
    toast.error(t('content.editor.fixErrors'))
    requestAnimationFrame(() => document.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus())
  },
)
const saving = computed(() => isSubmitting.value)
function saveAndRestart() {
  restartAfter.value = true
  void save()
}
useEditorGuard(dirty, save)

async function remove() {
  const s = item.data.value
  if (!s) return
  if (
    await confirm({
      title: t('content.streams.confirmDeleteOne', { name: s.name }),
      description: t('content.streams.confirmDeleteBody'),
      confirmText: t('content.actions.delete'),
      destructive: true,
    })
  ) {
    await (kind.value === 'created' ? createdChannelsApi.remove(s.id) : streamsApi.remove(s.id))
    resetForm({ values: values })
    setTreeBaseline(tree.value)
    toast.success(t('content.editor.deleted', { name: s.name }))
    void qc.invalidateQueries({ queryKey: [QK] })
    await router.push(base.value)
  }
}

const sourcesError = computed(() => (errors.value as Record<string, string | undefined>).sources)
const itemsError = computed(() => (errors.value as Record<string, string | undefined>).items)
const title = computed(() => (id.value == null ? t(`content.${words.value}.new`) : values.name || item.data.value?.name || ''))
</script>

<template>
  <EditorShell
    :is-new="id == null"
    :title="title"
    :back-to="base"
    :back-label="t(`content.${words}.back`)"
    :sections="allSections"
    :dirty="dirty"
    :saving="saving"
    :loading="id != null && item.isPending.value"
    :save-label="id == null ? t(`content.${words}.create`) : undefined"
    @save="save"
  >
    <template #meta>
      <!-- Wide screens show the status in the side summary. -->
      <div v-if="stream" class="shrink-0 xl:hidden"><StatusBadge :status="healthStatus(headerStream!)" :reason="healthReason(headerStream!.health)" /></div>
    </template>
    <template #actions>
      <Button v-if="id != null && item.data.value" variant="outline" :aria-label="t('content.actions.duplicate')" @click="dupOpen = true"><Copy /> <span class="hidden sm:inline">{{ t('content.actions.duplicate') }}</span></Button>
      <DropdownMenu v-if="id != null">
        <DropdownMenuTrigger as-child>
          <Button variant="outline" size="icon" :aria-label="t('common.more')"><EllipsisVertical /></Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem variant="destructive" @select="remove"><Trash2 /> {{ t('content.actions.delete') }}</DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </template>
    <template #footer>
      <Button v-if="id != null && kind !== 'created'" variant="outline" size="lg" class="hidden sm:inline-flex" :disabled="saving" @click="saveAndRestart">
        <RotateCw /> {{ t('content.editor.saveRestart') }}
      </Button>
    </template>

    <EditorSection id="basics" :title="t('content.editor.basics')" :description="t('content.editor.basicsHint')">
      <template #actions>
        <div class="flex gap-1.5">
          <FieldToggle name="enabled" :label="t('content.fields.enabled')" :hint="t('content.editor.enabledHint')"><Power /></FieldToggle>
          <FieldToggle name="is_adult" tone="warning" :label="t('content.fields.isAdult')" :hint="t('content.editor.adultHint')"><span class="text-[11px] font-bold">18+</span></FieldToggle>
        </div>
      </template>
      <div class="grid grid-cols-1 gap-5 sm:grid-cols-2">
        <FormInput name="name" :label="t('content.fields.name')" :autofocus="id == null" />
        <FormEntityPicker name="category_id" :label="t('content.fields.category')" :options="categoryOptions" :create="newCategory" :loading="categories.isFetching.value">
          <template #create-fields><AdultField v-model="newCategory.adult.value" /></template>
        </FormEntityPicker>
        <FormField v-slot="{ id: fid, describedBy }" name="epg_channel_id" :label="t('content.fields.epgChannel')" :description="epgOrigin">
          <div class="flex gap-2">
            <SearchSelect
              :id="fid"
              class="min-w-0 flex-1"
              :model-value="values.epg_channel_id"
              cache-key="epg-channels"
              :fetch="findEpg"
              :selected-label="epgLabel || epgPicked.data.value?.display_name || (values.epg_channel_id ? t('content.epg.channelN', { id: values.epg_channel_id }) : '')"
              :described-by="describedBy"
              :placeholder="t('content.epg.search')"
              clearable
              @update:model-value="(v) => setFieldValue('epg_channel_id', v)"
              @pick="(o) => (epgLabel = o.label)"
            />
            <Button v-if="id != null" variant="outline" size="icon-lg" class="size-11 md:size-9" :disabled="suggest.isPending.value" :aria-label="t('content.epg.suggest')" :title="t('content.epg.suggest')" @click="suggest.mutate()">
              <Sparkles />
            </Button>
          </div>
        </FormField>
        <BouquetsField ref="bouquetsField" kind="stream" :item-id="id" />
      </div>
      <ImageField name="logo_url" :label="t('content.fields.logoUrl')" :description="t('content.editor.logoHint')" />
      <FormTextarea name="notes" :label="t('content.editor.internalNotes')" :rows="2" />
    </EditorSection>

    <EditorSection v-if="kind === 'created'" id="items" :title="t('content.editor.items')" :description="t('content.created.itemsHint')">
      <CreatedItemsEditor :error="itemsError" />
    </EditorSection>
    <EditorSection v-else id="sources" :title="t('content.editor.sources')" :description="t('content.sources.hint')">
      <SourcesEditor ref="sourcesEditor" :radio="kind === 'radio'" :stream-id="id ?? undefined" :node-id="testNode" :servers="pullers" :active-source-id="activeSourceId" :error="sourcesError" @probed="(r) => (probe = r)" />
      <ModuleFormFields ref="modFields" form="stream" :entity-id="id ?? undefined" bare />
      <fieldset class="flex flex-col gap-3">
        <legend class="mb-1 text-sm font-medium">{{ t('content.healthChecks.title') }}</legend>
        <p class="text-[13px] text-muted-foreground">{{ t('content.healthChecks.hint') }}</p>
        <FormSwitch name="fast_detection" :label="t('content.healthChecks.fast')" :description="t('content.healthChecks.fastHint')" />
        <FormSwitch name="priority_backup" :label="t('content.healthChecks.priority')" :description="t('content.healthChecks.priorityHint')" />
        <HotStandbyField :stream-id="id ?? undefined" :sources="values.sources ?? []" />
        <FormSwitch name="fps_restart" :label="t('content.healthChecks.fps')" :description="t('content.healthChecks.fpsHint')" />
        <div v-if="values.fps_restart" class="max-w-xs">
          <FormInput name="fps_threshold" :label="t('content.healthChecks.fpsThreshold')" :description="t('content.healthChecks.fpsThresholdHint')" inputmode="numeric" />
        </div>
        <FormSwitch name="audio_restart_loss" :label="t('content.healthChecks.audio')" :description="t('content.healthChecks.audioHint')" />
      </fieldset>
    </EditorSection>

    <EditorSection v-if="kind !== 'created'" id="delivery" :title="t('content.editor.delivery')" :description="t('content.mode.hint')">
      <label class="flex items-start justify-between gap-4">
        <span>
          <span class="block text-sm font-medium">{{ t('content.mode.direct.name') }}</span>
          <span class="block text-[13px] text-muted-foreground">{{ t('content.mode.direct.hint') }}</span>
        </span>
        <Switch v-model="direct" class="mt-0.5" />
      </label>
      <template v-if="!direct">
        <FormSwitch name="on_demand" :label="t('content.editor.onDemand')" :description="t('content.onDemand.effect')" />
        <div v-if="onDemand" class="flex max-w-sm flex-col gap-1.5">
          <span id="lbl-llod" class="text-sm font-medium">{{ t('content.mode.llodLabel') }}</span>
          <Select v-model="llodKind">
            <SelectTrigger class="h-11 w-full md:h-9" aria-labelledby="lbl-llod"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="off">{{ t('content.mode.llodOff') }}</SelectItem>
              <SelectItem value="llod_ffmpeg">{{ t('content.mode.llod_ffmpeg.name') }}</SelectItem>
              <SelectItem value="llod" :disabled="!!llodBlocked && mode !== 'llod'">{{ t('content.mode.llod.name') }}</SelectItem>
            </SelectContent>
          </Select>
          <p class="text-[13px] text-muted-foreground">{{ llodKind === 'off' ? t('content.mode.llodOffHint') : t(`content.mode.${llodKind}.hint`) }}</p>
          <p v-if="llodBlocked" class="flex items-start gap-1.5 text-xs text-warning-foreground dark:text-warning">
            <TriangleAlert class="mt-0.5 size-3.5 shrink-0" aria-hidden="true" /> {{ llodBlocked }}
          </p>
        </div>
      </template>
      <p v-if="mode === 'direct'" class="text-[13px] text-muted-foreground">{{ t('content.mode.directWarning') }}</p>
      <div v-if="kind === 'live'" class="max-w-sm">
        <FormSelect name="dash_output" :label="t('content.dash.output.label')" :description="t('content.dash.output.hint')" :options="dashOptions" />
      </div>
      <p v-if="stream && 'parent_id' in stream && stream.parent_id" class="text-sm">
        {{ t('content.dash.isSub') }}
        <RouterLink :to="`${base}/${stream.parent_id}`" class="font-medium text-primary underline-offset-4 hover:underline">{{ t('content.dash.openParent') }}</RouterLink>
      </p>
      <div v-if="subs.data.value?.length" class="text-sm">
        <p class="mb-1 font-medium">{{ t('content.dash.subs') }}</p>
        <ul class="list-inside list-disc">
          <li v-for="c in subs.data.value" :key="c.id">
            <RouterLink :to="`${base}/${c.id}`" class="text-primary underline-offset-4 hover:underline">{{ c.name }}</RouterLink>
          </li>
        </ul>
      </div>
    </EditorSection>

    <EditorSection v-if="kind === 'live'" id="adaptive" :title="t('content.adaptive.title')" :description="t('content.adaptive.hint')">
      <AdaptiveSection :stream-id="id" :subs="subs.data.value ?? []" />
    </EditorSection>

    <!-- Created channels have no delivery section: on demand lives here. The idle time is the panel setting. -->
    <EditorSection v-if="kind === 'created'" id="ondemand" :title="t('content.editor.onDemand')" :description="t('content.onDemand.hint')">
      <FormSwitch name="on_demand" :label="t('content.onDemand.toggle')" :description="t('content.onDemand.effect')" />
    </EditorSection>

    <EditorSection id="servers" :title="t('content.editor.servers')" :description="t('content.nodes.hint')">
      <NodesEditor v-model="tree" :nodes="nodes.data.value ?? []" :loading="nodes.isPending.value" />
    </EditorSection>

    <EditorSection v-if="kind !== 'created'" id="archive" :title="t('content.archive.title')" :description="t('content.archive.hint')">
      <ArchiveSection :stream-id="id" :nodes="nodes.data.value ?? []" :loading="nodes.isPending.value" />
    </EditorSection>

    <EditorSection v-if="kind === 'live'" id="notices" :title="t('notices.channel')" :description="t('notices.channelHint')">
      <NoticePicker mode="channel" :model-value="values.notices ?? {}" @update:model-value="(v) => setFieldValue('notices', v)" />
    </EditorSection>

    <EditorSection id="advanced" :title="t('content.editor.advanced')" :description="t('content.advanced.hint')">
      <div v-if="kind !== 'created'" class="grid grid-cols-1 gap-5 sm:grid-cols-2">
        <FormInput name="user_agent" :label="t('content.advanced.userAgent')" :description="t('content.advanced.userAgentHint')" :placeholder="t('content.headers.useGlobal')" plain />
        <FormInput name="http_proxy" :label="t('content.advanced.proxy')" :description="t('content.advanced.proxyHint')" :placeholder="t('content.ph.proxy')" plain />
        <FormInput name="probe_size" :label="t('content.advanced.probeSize')" :description="t('content.advanced.defaultHint')" inputmode="numeric" />
        <FormInput name="analyze_duration_ms" :label="t('content.advanced.analyze')" :description="t('content.advanced.defaultHint')" inputmode="numeric" />
        <div v-if="mode !== 'llod' && mode !== 'direct'" class="flex flex-col gap-1.5 sm:col-span-2">
          <FormSelect name="ffmpeg_version" :label="t('content.advanced.ffmpeg')" :description="t('content.advanced.ffmpegHint')" :options="ffOptions" :loading="ffmpeg.isPending.value" />
          <p v-if="ffMissing.length" class="flex items-start gap-1.5 text-[13px] text-warning" role="status">
            <TriangleAlert class="mt-0.5 size-3.5 shrink-0" aria-hidden="true" /> {{ t('content.advanced.ffmpegMissing', { v: ffVersion, servers: ffMissing.join(', ') }) }}
          </p>
        </div>
      </div>
      <div v-if="kind !== 'created' && mode !== 'direct'" class="flex flex-col gap-3 rounded-md border p-4">
        <div>
          <p class="text-sm font-medium">{{ t('content.scheduledRestart.label') }}</p>
          <p class="text-[13px] text-muted-foreground">{{ t('content.scheduledRestart.hint') }}</p>
        </div>
        <ScheduledRestartField :model-value="values.scheduled_restart ?? null" :no-process="mode === 'llod'" @update:model-value="(v) => setFieldValue('scheduled_restart', v)" />
        <div v-if="restartState && values.scheduled_restart" class="flex flex-col gap-1 text-[13px] text-muted-foreground" role="status">
          <p>{{ restartState.next }}</p>
          <p v-if="restartState.last">{{ restartState.last }}</p>
          <p v-if="restartState.failed" class="flex items-start gap-1.5 text-warning"><TriangleAlert class="mt-0.5 size-3.5 shrink-0" aria-hidden="true" /> {{ restartState.failed }}</p>
        </div>
      </div>
      <FormInput name="custom_sid" :label="t('content.advanced.sid')" :description="t('content.advanced.sidHint')" plain />
      <FlagsEditor name="input_flags" :label="t('content.flags.input')" :description="t('content.flags.inputHint')" :allowed="ffmpeg.data.value?.allowed_input_flags ?? []" />
      <FlagsEditor name="output_flags" :label="t('content.flags.output')" :description="t('content.flags.outputHint')" :allowed="ffmpeg.data.value?.allowed_output_flags ?? []" />
    </EditorSection>

    <EditorSection v-for="m in moduleSections" :id="m.key" :key="m.key" :title="modText(m.module, m.def.title)">
      <ModuleView :component="m.def.component" :entity-id="id" />
    </EditorSection>

    <template v-if="stream" #aside>
      <LivePanel :stream="stream" @active-source="(p) => (activeSourceId = p)" />
    </template>
  </EditorShell>
  <DuplicateDialog v-if="item.data.value" v-model:open="dupOpen" kind="stream" :item="{ id: item.data.value.id, name: item.data.value.name, kind }" />
</template>
