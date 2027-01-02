<script setup lang="ts">
import { ChevronRight, FlaskConical, ListChecks, LoaderCircle, Lock, Plus, Trash2 } from '@lucide/vue'
import { Field, useFieldArray, useFormContext } from 'vee-validate'
import { useQuery } from '@tanstack/vue-query'
import { computed, reactive, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { toast } from 'vue-sonner'
import { ApiError } from '@/api/client'
import { streamsApi } from '@/api/content'
import { modulesApi } from '@/api/modules'
import { isYouTube } from '@/api/youtube'
import { errorMessage } from '@/api/errors'
import type { ProbeResult, StreamSource } from '@/api/types'
import FormEntityPicker from '@/components/form/FormEntityPicker.vue'
import FormInput from '@/components/form/FormInput.vue'
import FormSelect from '@/components/form/FormSelect.vue'
import FormSwitch from '@/components/form/FormSwitch.vue'
import FormTextarea from '@/components/form/FormTextarea.vue'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { useFormat } from '@/composables/useFormat'
import { useAuthStore } from '@/stores/auth'
import { useAccountCreate, useSourceAccounts } from '../shared/lib'
import ProbeView from '../shared/ProbeView.vue'
import TipButton from '../shared/TipButton.vue'
import ModuleSourceFields from '@/modules/ModuleSourceFields.vue'
import DashChoices from './DashChoices.vue'
import DashTracks from './DashTracks.vue'
import ReorderList from '../shared/ReorderList.vue'
import { NONE, byBitrate, keepsAllAudio, emptySource, headerLines, sourceNetwork, toFlags, type SourceForm, type StreamForm } from './form'

/**
 * Ordered sources of a stream, bound to the parent form ("sources"). The first is the primary,
 * the others are fallbacks in order. Each row is one line: URL, status, test, remove.
 * Test runs ffprobe on the server chosen for the channel (nodeId), saved or not; "Test all" runs every source, a few at a time.
 */
const props = defineProps<{ streamId?: number; nodeId?: number; servers?: { id: number; name: string }[]; activeSourceId?: number | null; error?: string; radio?: boolean }>()
const emit = defineEmits<{ probed: [ProbeResult] }>()
const { t, te } = useI18n()
const fmt = useFormat()
const { fields, push, remove, move } = useFieldArray<SourceForm>('sources')
const accounts = useSourceAccounts()
const accountMax = ref<number | string>(0)
const newAccount = useAccountCreate(accountMax)
const netModes = computed(() => [
  { value: 'system', label: t('content.sources.net.system') },
  { value: 'custom', label: t('content.sources.net.custom') },
])
const dnsModes = computed(() => [
  { value: 'system', label: t('content.sources.net.system') },
  { value: 'dns', label: t('content.sources.net.dnsServer') },
  { value: 'doh', label: t('content.sources.net.doh') },
])
const proxyPlaceholder = 'socks5://user:pass@10.0.0.1:1080'
const dnsLabel = (s: SourceForm) => (s.net_dns_mode === 'doh' ? t('content.sources.net.dohUrl') : t('content.sources.net.dnsServer'))
const dnsPlaceholder = (s: SourceForm) => (s.net_dns_mode === 'doh' ? 'https://cloudflare-dns.com/dns-query' : '1.1.1.1')
const accountOptions = computed(() => [
  { value: NONE, label: t('content.sources.noAccount') },
  ...(accounts.data.value ?? []).map((a) => ({
    value: String(a.id),
    label: a.max_connections ? t('content.sources.accountLimit', { name: a.name, max: a.max_connections }) : a.name,
  })),
])

const form = useFormContext<StreamForm>()

// Plugins that can give the URL of a source (hook stream.url).
const auth = useAuthStore()
const modules = useQuery({ queryKey: ['modules', 'list'], queryFn: modulesApi.list, enabled: computed(() => auth.can('modules:read')), meta: { silent: true } })
const urlModules = computed(() =>
  (modules.data.value?.data ?? []).filter((m) => m.enabled && m.filters?.some((f) => f.name === 'stream.url')).map((m) => ({ value: m.id, label: m.name })),
)
/** A saved plugin that is off, removed or not listed for this admin stays in the list by its id. */
const urlModuleOptions = (s: SourceForm) =>
  s.url_module && !urlModules.value.some((o) => o.value === s.url_module) ? [...urlModules.value, { value: s.url_module, label: s.url_module }] : urlModules.value
/** Servers of the channel without the plugin of the source, when it runs on servers. */
function pluginMissing(s: SourceForm) {
  const m = s.url_module_on ? modules.data.value?.data.find((x) => x.id === s.url_module) : undefined
  return m?.has_servers ? (props.servers ?? []).filter((n) => !m.nodes.some((x) => x.id === n.id)).map((n) => n.name).join(', ') : ''
}
// With one plugin there is nothing to choose.
watch(
  () => (form.values.sources ?? []).map((s) => !!s.url_module_on && !s.url_module),
  (missing) => {
    const only = urlModules.value.length === 1 ? urlModules.value[0]!.value : ''
    if (only) missing.forEach((m, i) => m && form.setFieldValue(`sources.${i}.url_module` as never, only as never))
  },
)

// Module fields of each row (slot form:source), by field key.
type ModRow = InstanceType<typeof ModuleSourceFields>
const modRows = reactive(new Map<string | number, ModRow>())
const setModRow = (key: string | number, el: unknown) => (el ? modRows.set(key, el as ModRow) : modRows.delete(key))
/** Runs after the channel was saved: `saved` holds the sources in the order of the rows. */
async function saveModules(streamId: number, saved: StreamSource[]) {
  await Promise.all(
    fields.value.map((f, position) => modRows.get(f.key)?.save({ streamId, sourceId: saved[position]?.id, position, url: saved[position]?.url ?? f.value.url.trim(), probe: probes.get(f.key)?.result })),
  )
}
const modulesDirty = computed(() => [...modRows.values()].some((r) => r.dirty))
defineExpose({ saveModules, modulesDirty })
/** Keyed by the field array key: unsaved rows have no id yet. */
const probes = reactive(new Map<string | number, { loading: boolean; result?: ProbeResult; error?: string }>())
const expanded = reactive(new Set<string | number>())
const same = (a: SourceForm, b?: SourceForm) =>
  !!b && a.url === b.url && (a.user_agent ?? '') === (b.user_agent ?? '') && (a.headers ?? '') === (b.headers ?? '') && JSON.stringify(sourceNetwork(a)) === JSON.stringify(sourceNetwork(b))

// One at a time: vee-validate only maps the latest of parallel schema runs to field paths.
async function valid(i: number) {
  return (await form.validateField(`sources[${i}].url`)).valid && (await form.validateField(`sources[${i}].headers`)).valid
}
async function run(key: string | number, i: number) {
  const s = form.values.sources?.[i]
  if (!s) return
  probes.set(key, { loading: true })
  try {
    // Saved and unchanged: probe the saved source. Anything else: probe what is typed now.
    // The server fills in the channel and panel headers (source over channel over panel).
    const saved = form.meta.value.initialValues?.sources?.find((x) => x.id != null && x.id === s.id)
    const result =
      props.streamId && s.id && same(s, saved)
        ? await streamsApi.probe(props.streamId, s.id, props.nodeId)
        : await streamsApi.probeUrl({
            url: s.url.trim(),
            user_agent: (s.user_agent ?? '').trim() || form.values.user_agent?.trim() || undefined,
            headers: Object.fromEntries(headerLines(s.headers)),
            stream_id: props.streamId,
            node_id: props.nodeId,
            network: sourceNetwork(s),
          })
    probes.set(key, { loading: false, result })
    // Kept with the source: the qualities show again when the channel is opened.
    if (result.ok || isProtected(result)) {
      const list = result.qualities ?? []
      form.setFieldValue(`sources.${i}.qualities` as never, list as never)
      // One of each is always chosen: the highest quality and the first audio (HLS: every audio) until someone picks another.
      if (!list.some((q) => q.id === s.variant)) form.setFieldValue(`sources.${i}.variant` as never, (byBitrate(list)[0]?.id ?? '') as never)
      const audio = result.audio_tracks ?? []
      form.setFieldValue(`sources.${i}.audio_tracks` as never, audio as never)
      if (s.audio_variant !== NONE && !audio.some((a) => a.id === s.audio_variant)) form.setFieldValue(`sources.${i}.audio_variant` as never, (keepsAllAudio(s.url) ? '' : (audio[0]?.id ?? '')) as never)
    }
    // The source only opened with these options: the channel needs them too.
    if (result.input_args?.length) {
      const add = toFlags(result.input_args)
      form.setFieldValue('input_flags', [...(form.values.input_flags ?? []).filter((f) => !add.some((a) => a.flag === f.flag)), ...add])
      toast.info(t('content.sources.argsAdded', { args: result.input_args.join(' ') }))
    }
    emit('probed', result)
  } catch (e) {
    const fields = e instanceof ApiError && e.code === 'validation_failed' ? (e.details as { fields?: Record<string, string> } | undefined)?.fields : undefined
    if (fields) {
      for (const [k, m] of Object.entries(fields)) form.setFieldError(`sources[${i}].${k}` as never, `content.validation.server|${JSON.stringify({ message: m })}`)
      probes.set(key, { loading: false, error: t('content.editor.fixErrors') })
    } else probes.set(key, { loading: false, error: errorMessage(e) })
  }
}
// Another address has other qualities. A new token (after ?) keeps the choice.
let urlBefore = ''
const urlFocus = (i: number) => (urlBefore = form.values.sources?.[i]?.url ?? '')
function urlChanged(i: number) {
  const base = (u = '') => u.trim().split('?')[0]
  if (base(urlBefore) === base(form.values.sources?.[i]?.url)) return
  form.setFieldValue(`sources.${i}.variant` as never, '' as never)
  form.setFieldValue(`sources.${i}.qualities` as never, [] as never)
  form.setFieldValue(`sources.${i}.audio_variant` as never, '' as never)
  form.setFieldValue(`sources.${i}.audio_tracks` as never, [] as never)
}
async function probe(key: string | number, i: number) {
  if (await valid(i)) await run(key, i)
}

// ponytail: 3 probes at once, each holds a node ffprobe for up to 15 s. Raise it if nodes take more.
const LIMIT = 3
const testingAll = ref(false)
async function testAll() {
  testingAll.value = true
  try {
    const todo: [string | number, number][] = []
    for (const [i, f] of fields.value.entries()) if (f.value.url?.trim() && (await valid(i))) todo.push([f.key, i])
    const next = async (): Promise<void> => {
      const job = todo.shift()
      if (!job) return
      await run(...job)
      return next()
    }
    await Promise.all(Array.from({ length: Math.min(LIMIT, todo.length) }, next))
  } finally {
    testingAll.value = false
  }
}

/** A protected DASH source offers its video and audio like any other; the notice comes below them. */
const isProtected = (r?: ProbeResult) => r?.error_code === 'encrypted_source' && !!r.qualities?.length
/** "OK · 1080p · H.264/AAC · 4.2 Mbps · 320 ms", or the error in one line. */
const codec = (c?: string) => ({ h264: 'H.264', hevc: 'H.265', h265: 'H.265', aac: 'AAC', mp3: 'MP3', ac3: 'AC-3', eac3: 'E-AC-3', mp2: 'MP2' })[c ?? ''] ?? (c ?? '').toUpperCase()
function summary(p: { result?: ProbeResult; error?: string }) {
  const r = p.result
  if (!r) return p.error ?? ''
  if (!r.ok) return t(`content.probe.errors.${r.error_code && te(`content.probe.errors.${r.error_code}`) ? r.error_code : 'probe_failed'}`)
  const v = r.video?.[0]
  const codecs = [codec(v?.codec), codec(r.audio?.[0]?.codec)].filter(Boolean).join('/')
  return [
    t('content.sources.ok'),
    v?.height ? `${v.height}p` : '',
    codecs,
    r.bitrate_kbps ? fmt.bitrate(r.bitrate_kbps * 1000) : '',
    r.duration_ms_to_open != null ? t('content.probe.ms', { ms: fmt.number(r.duration_ms_to_open) }) : '',
  ]
    .filter(Boolean)
    .join(' · ')
}

/** Status dot and a word: a fresh test wins over the saved state. */
function status(f: { key: string | number; value: SourceForm }) {
  const p = probes.get(f.key)
  if (p?.loading) return { tone: 'busy', text: t('content.sources.testingShort') }
  if (isProtected(p?.result)) return { tone: 'idle', text: t('content.dash.protected') }
  if (p) return p.result?.ok ? { tone: 'ok', text: t('content.sources.ok') } : { tone: 'bad', text: t('content.sources.error') }
  if (props.activeSourceId != null && f.value.id === props.activeSourceId) return { tone: 'ok', text: t('content.sources.inUse') }
  if (f.value.last_status === 'error') return { tone: 'bad', text: t('content.sources.failing'), title: f.value.last_error }
  if (f.value.last_status === 'ok') return { tone: 'idle', text: t('content.sources.standby') }
  return null
}
const dot: Record<string, string> = { ok: 'bg-success', bad: 'bg-destructive', idle: 'bg-muted-foreground/50' }

const ownHeaders = (s: SourceForm) => headerLines(s.headers).length + (s.user_agent?.trim() ? 1 : 0)
const errText = (m?: string) => {
  if (!m) return ''
  const [k, raw] = m.split('|')
  return k && te(k) ? t(k, raw ? (JSON.parse(raw) as Record<string, unknown>) : {}) : t('validation.invalid')
}
const hostOf = (url: string) => {
  try {
    return new URL(url).host
  } catch {
    return url
  }
}
const label = (s: SourceForm, i: number) => t('content.sources.nth', { n: i + 1 }) + (s.url ? ` (${hostOf(s.url)})` : '')
const role = (i: number) => (i === 0 ? t('content.sources.primary') : t('content.sources.fallbackN', { n: i }))
</script>

<template>
  <p v-if="error" class="text-[13px] font-medium text-destructive" role="alert">{{ t(error) }}</p>
  <ReorderList :items="fields" :item-key="(f) => f.key" :item-label="(f, i) => label(f.value, i)" dense @move="move">
    <template #default="{ item: field, index: i }">
      <div class="flex flex-col gap-1.5">
        <Field v-slot="{ field: input, errorMessage: err }" :name="`sources[${i}].url`">
        <div class="flex items-center gap-2">
            <input
              v-bind="input"
              :id="`src-${field.key}`"
              :value="input.value ?? ''"
              type="text"
              inputmode="url"
              autocapitalize="off"
              :spellcheck="false"
              :placeholder="t('content.ph.source')"
              :aria-label="`${role(i)}: ${t('content.sources.url')}`"
              :aria-invalid="err ? true : undefined"
              :aria-describedby="err ? `src-${field.key}-err` : undefined"
              class="h-11 w-full min-w-0 flex-1 rounded-lg border border-input bg-card px-3 font-mono text-sm text-foreground outline-none placeholder:font-sans placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 aria-invalid:border-destructive md:h-9 md:text-[13px] dark:bg-input/30"
              @focus="urlFocus(i)"
              @change="urlChanged(i)"
            />
          <span v-if="status(field)" class="flex shrink-0 items-center gap-1.5 text-xs text-muted-foreground" :title="status(field)!.title">
            <LoaderCircle v-if="status(field)!.tone === 'busy'" class="size-3 animate-spin" aria-hidden="true" />
            <span v-else :class="['size-2 rounded-full', dot[status(field)!.tone]]" aria-hidden="true" />
            <span class="hidden sm:inline">{{ status(field)!.text }}</span>
            <span class="sr-only sm:hidden">{{ status(field)!.text }}</span>
          </span>
          <TipButton size="icon-sm" class="size-9 md:size-7" :label="t('content.sources.testOne', { name: label(field.value, i) })" :tip="t('content.sources.test')" :disabled="probes.get(field.key)?.loading" @click="probe(field.key, i)">
            <FlaskConical />
          </TipButton>
          <TipButton
            variant="ghost"
            size="icon-sm"
            class="size-9 md:size-7"
            :label="t('content.sources.remove', { name: label(field.value, i) })"
            :tip="t('content.actions.delete')"
            :disabled="fields.length === 1"
            @click="remove(i)"
          >
            <Trash2 />
          </TipButton>
        </div>
        <p v-if="err" :id="`src-${field.key}-err`" class="text-[13px] font-medium text-destructive">{{ errText(err) }}</p>
        </Field>
        <p v-if="isYouTube(field.value.url) && !field.value.qualities?.length && !probes.has(field.key)" class="text-xs text-muted-foreground">{{ t('youtube.source') }}</p>

        <template v-if="probes.get(field.key) && !probes.get(field.key)!.loading && !isProtected(probes.get(field.key)!.result)">
          <button
            type="button"
            class="flex min-w-0 items-center gap-1 rounded text-left text-xs focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
            :aria-expanded="expanded.has(field.key)"
            @click="expanded.has(field.key) ? expanded.delete(field.key) : expanded.add(field.key)"
          >
            <ChevronRight :class="['size-3.5 shrink-0 text-muted-foreground transition-transform', expanded.has(field.key) && 'rotate-90']" aria-hidden="true" />
            <span :class="['truncate tabular', probes.get(field.key)!.result?.ok ? 'text-success' : 'text-destructive']" aria-live="polite">{{ summary(probes.get(field.key)!) }}</span>
          </button>
          <ProbeView v-if="expanded.has(field.key)" v-bind="probes.get(field.key)" />
        </template>
        <p v-else-if="!probes.has(field.key) && field.value.last_status === 'error' && field.value.last_error" class="truncate text-xs text-destructive" :title="field.value.last_error">{{ field.value.last_error }}</p>
        <div v-if="field.value.qualities?.length || field.value.audio_tracks?.length" class="flex flex-wrap items-end gap-2">
          <DashTracks :video="field.value.qualities ?? []" :audio="field.value.audio_tracks ?? []" :subtitles="probes.get(field.key)?.result?.subtitle_tracks ?? []" :index="i" :radio="radio" />
          <DashChoices v-if="(field.value.qualities?.length ?? 0) > 1 && !radio" :list="field.value.qualities" :index="i" :stream-id="streamId" />
        </div>
        <p v-if="isProtected(probes.get(field.key)?.result)" class="flex items-start gap-2 rounded-lg border bg-muted/40 px-3 py-2 text-[13px]" role="status">
          <Lock class="mt-0.5 size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />{{ t('content.dash.protectedNote') }}
        </p>

        <div class="flex flex-wrap items-start gap-x-4 gap-y-2">
        <details class="group self-center open:basis-full">
          <summary class="flex w-fit cursor-pointer list-none items-center gap-1 rounded text-xs text-muted-foreground hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none">
            <ChevronRight class="size-3.5 transition-transform group-open:rotate-90" aria-hidden="true" />
            {{ ownHeaders(field.value) ? t('content.headers.own', { n: ownHeaders(field.value) }, ownHeaders(field.value)) : t('content.headers.channel') }}
            <template v-if="field.value.account_id && field.value.account_id !== NONE"> · {{ t('content.sources.account') }}</template>
            <template v-if="field.value.enabled === false"> · {{ t('content.sources.off') }}</template>
            <template v-if="field.value.net_mode === 'custom'"> · {{ t('content.sources.net.custom') }}</template>
            <template v-if="field.value.url_module_on && field.value.url_module"> · {{ urlModuleOptions(field.value).find((o) => o.value === field.value.url_module)?.label }}</template>
          </summary>
          <div class="mt-3 grid gap-4 rounded-lg border p-3 sm:grid-cols-2">
            <FormInput :name="`sources[${i}].user_agent`" :label="t('content.sources.userAgent')" :description="t('content.sources.userAgentHint')" :placeholder="t('content.headers.useChannel')" plain />
            <FormEntityPicker :name="`sources[${i}].account_id`" :label="t('content.sources.account')" :description="t('content.sources.accountHint')" :options="accountOptions" :create="newAccount">
              <template #create-fields>
                <div class="flex flex-col gap-1.5">
                  <label :for="`account-max-${i}`" class="text-sm font-medium">{{ t('content.sources.maxConnections') }}</label>
                  <Input :id="`account-max-${i}`" v-model="accountMax" type="number" min="0" inputmode="numeric" class="h-11 md:h-9" :aria-describedby="`${`account-max-${i}`}-hint`" />
                  <p :id="`${`account-max-${i}`}-hint`" class="text-[13px] text-muted-foreground">{{ t('content.sources.maxConnectionsHint') }}</p>
                </div>
              </template>
            </FormEntityPicker>
            <div class="sm:col-span-2">
              <FormTextarea :name="`sources[${i}].headers`" :label="t('content.sources.headers')" :description="t('content.sources.headersHint')" :rows="2" :placeholder="t('content.ph.headers')" />
            </div>
            <div class="flex flex-col gap-4 sm:col-span-2">
              <FormSelect :name="`sources[${i}].net_mode`" :label="t('content.sources.net.label')" :description="t('content.sources.net.hint')" :options="netModes" />
              <div v-if="field.value.net_mode === 'custom'" class="grid gap-4 sm:grid-cols-2">
                <FormInput :name="`sources[${i}].net_proxy`" :label="t('content.sources.net.proxy')" :description="t('content.sources.net.proxyHint')" :placeholder="proxyPlaceholder" plain />
                <FormInput :name="`sources[${i}].net_bind`" :label="t('content.sources.net.bind')" :description="t('content.sources.net.bindHint')" placeholder="eth1 / 10.0.0.5" plain />
                <FormSelect :name="`sources[${i}].net_dns_mode`" :label="t('content.sources.net.dns')" :options="dnsModes" />
                <FormInput v-if="field.value.net_dns_mode !== 'system'" :name="`sources[${i}].net_dns`" :label="dnsLabel(field.value)" :placeholder="dnsPlaceholder(field.value)" plain />
              </div>
            </div>
            <div v-if="urlModules.length || field.value.url_module" class="flex flex-col gap-4 sm:col-span-2">
              <FormSwitch :name="`sources[${i}].url_module_on`" :label="t('content.sources.urlModule')" :description="t('content.sources.urlModuleHint')" />
              <FormSelect v-if="field.value.url_module_on" :name="`sources[${i}].url_module`" :label="t('content.sources.plugin')" :options="urlModuleOptions(field.value)" />
              <p v-if="pluginMissing(field.value)" class="text-sm text-destructive" role="status">{{ t('content.sources.pluginMissing', { list: pluginMissing(field.value) }) }}</p>
            </div>
            <FormSwitch :name="`sources[${i}].enabled`" :label="t('content.sources.enabled')" :description="t('content.sources.enabledHint')" />
          </div>
        </details>
        <ModuleSourceFields :ref="(el) => setModRow(field.key, el)" :source="{ streamId, sourceId: field.value.id, position: i, url: field.value.url ?? '', probe: probes.get(field.key)?.result }" />
        </div>
      </div>
    </template>
  </ReorderList>
  <div class="flex flex-wrap gap-2">
    <Button variant="outline" @click="push(emptySource())"><Plus /> {{ t('content.sources.add') }}</Button>
    <Button v-if="fields.length > 1" variant="outline" :disabled="testingAll" @click="testAll">
      <LoaderCircle v-if="testingAll" class="animate-spin" /><ListChecks v-else /> {{ t('content.sources.testAll') }}
    </Button>
  </div>
</template>
