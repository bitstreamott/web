<script setup lang="ts">
import { Copy, EllipsisVertical, Power, FlaskConical, LoaderCircle, Trash2, TriangleAlert, Wand2 } from '@lucide/vue'
import { useMutation, useQuery, useQueryClient } from '@tanstack/vue-query'
import { useForm } from 'vee-validate'
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute, useRouter } from 'vue-router'
import { toast } from 'vue-sonner'
import { moviesApi, vodJobsApi } from '@/api/content'
import type { Movie, MovieCreate, ProbeResult, TmdbDetails, VodJobsResult } from '@/api/types'
import FormInput from '@/components/form/FormInput.vue'
import FormEntityPicker from '@/components/form/FormEntityPicker.vue'
import FormSelect from '@/components/form/FormSelect.vue'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { confirm } from '@/composables/useConfirm'
import { zodForm } from '@/lib/zod-form'
import AdultField from '../shared/AdultField.vue'
import EditorSection from '../shared/EditorSection.vue'
import DuplicateDialog from '../shared/DuplicateDialog.vue'
import EditorShell from '../shared/EditorShell.vue'
import ImageField from '../shared/ImageField.vue'
import ProbeView from '../shared/ProbeView.vue'
import { QK, useCategories, useAccountCreate, useCategoryCreate, useEditorGuard, useNodes, useSourceAccounts } from '../shared/lib'
import { NONE } from '../streams/form'
import BouquetsField from '../shared/BouquetsField.vue'
import FieldToggle from '../shared/FieldToggle.vue'
import { jobsToast } from './jobs'
import MetaFields from './MetaFields.vue'
import ReprocessDialog from './ReprocessDialog.vue'
import TmdbActions from './TmdbActions.vue'
import VodJobs from './VodJobs.vue'
import { movieBody, movieSchema, tmdbValues, toMovieForm, type MovieForm } from './vodForm'

const route = useRoute()
const router = useRouter()
const { t } = useI18n()
const qc = useQueryClient()
const dupOpen = ref(false)
const id = computed(() => (route.params.id === 'new' ? null : Number(route.params.id)))

const movie = useQuery({ queryKey: computed(() => [QK, 'movie', id.value]), queryFn: () => moviesApi.get(id.value!), enabled: computed(() => id.value != null) })
const categories = useCategories('movie')
const newCategory = useCategoryCreate('movie')
const nodes = useNodes()
const accounts = useSourceAccounts()
const accountMax = ref<number | string>(0)
const newAccount = useAccountCreate(accountMax)

const { values, meta, resetForm, handleSubmit, isSubmitting, setFieldValue } = useForm<MovieForm>({
  validationSchema: zodForm(movieSchema),
  initialValues: toMovieForm(),
})
watch(() => movie.data.value, (m) => m && resetForm({ values: toMovieForm(m) }), { immediate: true })
watch(id, (v) => v == null && resetForm({ values: toMovieForm() }))

/**
 * How the file reaches players (XC_VM source options). Stored as
 * source_kind + direct_source; "download" is a url source plus a job that
 * copies it to a storage server after saving.
 */
type Mode = 'direct' | 'relay' | 'download' | 'local'
const MODES: Mode[] = ['relay', 'direct', 'download', 'local']
const mode = ref<Mode>('relay')
const modeOf = (f: MovieForm): Mode => (f.source_kind === 'local' ? 'local' : f.direct_source ? 'direct' : 'relay')
watch(() => movie.data.value, (m) => m && (mode.value = modeOf(toMovieForm(m))), { immediate: true })
watch(id, (v) => v == null && (mode.value = 'relay'))
function pickMode(m: Mode) {
  mode.value = m
  setFieldValue('source_kind', m === 'local' ? 'local' : 'url')
  setFieldValue('direct_source', m === 'direct')
}
const downloadNode = ref(NONE)
const jobsBox = ref<{ refetch: () => unknown } | null>(null)
const bouquetsField = ref<{ save: (id: number) => Promise<void> } | null>(null)
const reprocessOpen = ref(false)
function applyTmdb(d: TmdbDetails) {
  for (const [k, v] of Object.entries(tmdbValues(d, values, 'movie'))) setFieldValue(k as keyof MovieForm, v as never)
}
function refreshed(m: Movie) {
  resetForm({ values: toMovieForm(m) })
  qc.setQueryData([QK, 'movie', m.id], m)
  void qc.invalidateQueries({ queryKey: [QK, 'movies'] })
}
function onReprocess(r: VodJobsResult) {
  jobsToast(r)
  void jobsBox.value?.refetch()
}
function jobDone() {
  void qc.invalidateQueries({ queryKey: [QK, 'movie', id.value] })
}

const none = computed(() => ({ value: NONE, label: t('content.categories.none') }))
const categoryOptions = computed(() => [none.value, ...(categories.data.value ?? []).map((c) => ({ value: String(c.id), label: c.name }))])
const storageOptions = computed(() => [
  { value: NONE, label: t('content.vod.pickStorage') },
  ...(nodes.data.value ?? []).filter((n) => n.is_storage).map((n) => ({ value: String(n.id), label: n.name || n.hostname })),
])
const accountOptions = computed(() => [
  { value: NONE, label: t('content.sources.noAccount') },
  ...(accounts.data.value ?? []).map((a) => ({ value: String(a.id), label: a.name })),
])

const save = handleSubmit(
  async (v) => {
    const isNew = id.value == null
    const body = movieBody(v) as MovieCreate
    if (mode.value === 'download' && downloadNode.value === NONE) {
      toast.error(t('content.vodSource.pickStorage'))
      return
    }
    const saved = isNew ? await moviesApi.create(body) : await moviesApi.update(id.value, body)
    await bouquetsField.value?.save(saved.id)
    if (mode.value === 'download') {
      jobsToast(await vodJobsApi.create({ kind: 'movie', ids: [saved.id], action: 'download', storage_node_id: Number(downloadNode.value) }))
      mode.value = 'relay'
      void jobsBox.value?.refetch()
    }
    resetForm({ values: toMovieForm(saved) })
    qc.setQueryData([QK, 'movie', saved.id], saved)
    void qc.invalidateQueries({ queryKey: [QK, 'movies'] })
    toast.success(t(isNew ? 'content.editor.created' : 'content.editor.saved', { name: saved.name }))
    if (isNew) await router.replace(`/movies/${saved.id}`)
  },
  () => toast.error(t('content.editor.fixErrors')),
)
useEditorGuard(computed(() => meta.value.dirty), save)

const probe = useMutation({
  mutationFn: () => moviesApi.probe(id.value!),
  onSuccess: (r) => {
    if (r.ok) toast.success(t('content.vod.probeOk'))
    else toast.error(r.error || t('content.sources.testFailed'))
    void qc.invalidateQueries({ queryKey: [QK, 'movie', id.value] })
  },
})
const probeInfo = computed(() => (probe.data.value ?? (movie.data.value?.probe as unknown as ProbeResult | undefined)) || null)

async function remove() {
  const m = movie.data.value
  if (!m) return
  if (await confirm({ title: t('content.vod.confirmDeleteOne', { name: m.name }), description: t('content.vod.confirmDeleteBody'), confirmText: t('content.actions.delete'), destructive: true })) {
    await moviesApi.remove(m.id)
    resetForm({ values })
    toast.success(t('content.editor.deleted', { name: m.name }))
    void qc.invalidateQueries({ queryKey: [QK, 'movies'] })
    await router.push('/movies')
  }
}

const sections = computed(() => [
  { id: 'basics', label: t('content.editor.basics') },
  { id: 'file', label: t('content.vod.file') },
  { id: 'details', label: t('content.vod.details') },
])
</script>

<template>
  <EditorShell
    :is-new="id == null"
    :title="id == null ? t('content.vod.newMovie') : values.name || movie.data.value?.name || ''"
    back-to="/movies"
    :back-label="t('content.vod.backMovies')"
    :sections="sections"
    :dirty="meta.dirty"
    :saving="isSubmitting"
    :loading="id != null && movie.isPending.value"
    :save-label="id == null ? t('content.vod.createMovie') : undefined"
    @save="save"
  >
    <template #actions>
      <Button v-if="id != null && movie.data.value" variant="outline" :aria-label="t('content.actions.duplicate')" @click="dupOpen = true"><Copy /> <span class="hidden sm:inline">{{ t('content.actions.duplicate') }}</span></Button>
      <DropdownMenu v-if="id != null">
        <DropdownMenuTrigger as-child><Button variant="outline" size="icon" :aria-label="t('common.more')"><EllipsisVertical /></Button></DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem variant="destructive" @select="remove"><Trash2 /> {{ t('content.actions.delete') }}</DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </template>

    <EditorSection id="basics" :title="t('content.editor.basics')">
      <template #actions>
        <div class="flex gap-1.5">
          <FieldToggle name="enabled" :label="t('content.fields.enabled')" :hint="t('content.vod.enabledHint')"><Power /></FieldToggle>
          <FieldToggle name="is_adult" tone="warning" :label="t('content.fields.isAdult')" :hint="t('content.vod.adultHint')"><span class="text-[11px] font-bold">18+</span></FieldToggle>
        </div>
      </template>
      <div class="grid grid-cols-1 gap-5 sm:grid-cols-5">
        <div class="sm:col-span-2"><FormInput name="name" :label="t('content.fields.name')" :autofocus="id == null" /></div>
        <div class="sm:col-span-2"><FormEntityPicker name="category_id" :label="t('content.fields.category')" :options="categoryOptions" :create="newCategory" :loading="categories.isFetching.value">
          <template #create-fields><AdultField v-model="newCategory.adult.value" /></template>
        </FormEntityPicker></div>
        <FormInput name="year" :label="t('content.vod.year')" inputmode="numeric" />
      </div>
      <TmdbActions kind="movie" :item-id="id" :tmdb-id="movie.data.value?.tmdb_id" :status="movie.data.value?.tmdb_status" :name="values.name" :year="values.year" :dirty="meta.dirty" @pick="applyTmdb" @refreshed="(m) => refreshed(m as Movie)" />
      <ImageField name="poster_url" :label="t('content.vod.poster')" shape="poster" />
      <BouquetsField ref="bouquetsField" kind="movie" :item-id="id" />
    </EditorSection>

    <EditorSection id="file" :title="t('content.vod.file')" :description="t('content.vod.fileHint')">
      <template #actions>
        <Button v-if="id != null && movie.data.value?.source_kind === 'local'" variant="outline" size="sm" @click="reprocessOpen = true"><Wand2 /> {{ t('content.vodJobs.reprocess') }}</Button>
        <Button v-if="id != null" variant="outline" size="sm" :disabled="probe.isPending.value" @click="probe.mutate()">
          <LoaderCircle v-if="probe.isPending.value" class="animate-spin" /><FlaskConical v-else /> {{ t('content.vod.probe') }}
        </Button>
      </template>
      <fieldset class="flex flex-col gap-2">
        <legend class="mb-1 text-sm font-medium">{{ t('content.vodSource.title') }}</legend>
        <div class="grid grid-cols-1 gap-2 sm:grid-cols-2">
          <label
            v-for="m in MODES"
            :key="m"
            class="flex cursor-pointer gap-3 rounded-lg border p-3 has-checked:border-primary has-checked:bg-primary/5 has-focus-visible:ring-3 has-focus-visible:ring-ring/50"
          >
            <input type="radio" name="source-mode" class="mt-1 accent-primary" :value="m" :checked="mode === m" @change="pickMode(m)" />
            <span>
              <span class="block text-sm font-medium">{{ t(`content.vodSource.${m}.title`) }}</span>
              <span class="block text-[13px] text-muted-foreground">{{ t(`content.vodSource.${m}.body`) }}</span>
            </span>
          </label>
        </div>
        <p v-if="mode === 'direct'" class="flex gap-2 rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-sm" role="alert">
          <TriangleAlert class="mt-0.5 size-4 shrink-0 text-amber-600" aria-hidden="true" />{{ t('content.vodSource.direct.warning') }}
        </p>
        <p v-if="mode === 'local'" class="text-[13px] text-muted-foreground">{{ t('content.vodSource.local.note') }}</p>
      </fieldset>
      <div class="grid grid-cols-1 gap-5 sm:grid-cols-2">
        <FormSelect v-if="values.source_kind === 'local'" name="storage_node_id" :label="t('content.vod.storageNode')" :options="storageOptions" />
        <div v-if="mode === 'download'" class="flex flex-col gap-1.5">
          <label for="download-node" class="text-sm font-medium">{{ t('content.vodSource.download.node') }}</label>
          <select id="download-node" v-model="downloadNode" class="h-11 rounded-lg border border-input bg-card px-3 text-base md:h-9 md:text-sm dark:bg-input/30">
            <option v-for="o in storageOptions" :key="o.value" :value="o.value">{{ o.label }}</option>
          </select>
        </div>
        <FormEntityPicker v-if="values.source_kind === 'url'" name="account_id" :label="t('content.sources.account')" :description="t('content.sources.accountHint')" :options="accountOptions" :create="newAccount">
          <template #create-fields>
            <div class="flex flex-col gap-1.5">
              <label :for="'new-account-max'" class="text-sm font-medium">{{ t('content.sources.maxConnections') }}</label>
              <Input :id="'new-account-max'" v-model="accountMax" type="number" min="0" inputmode="numeric" class="h-11 md:h-9" :aria-describedby="`${'new-account-max'}-hint`" />
              <p :id="`${'new-account-max'}-hint`" class="text-[13px] text-muted-foreground">{{ t('content.sources.maxConnectionsHint') }}</p>
            </div>
          </template>
        </FormEntityPicker>
      </div>
      <FormInput
        name="source_url"
        :label="values.source_kind === 'local' ? t('content.vod.filePath') : t('content.vod.fileUrl')"
        :placeholder="values.source_kind === 'local' ? t('content.ph.path') : t('content.ph.url')"
        plain
      />
      <div class="grid grid-cols-1 gap-5 sm:grid-cols-3">
        <FormInput name="container" :label="t('content.vod.container')" :description="t('content.vod.containerHint')" placeholder="mp4" plain />
        <FormInput name="duration_min" :label="t('content.vod.durationMin')" inputmode="numeric" />
        <FormInput name="country" :label="t('content.vod.country')" />
      </div>
      <FormInput name="collection" :label="t('content.vod.collection')" :description="t('content.vod.collectionHint')" />
      <VodJobs v-if="id != null" ref="jobsBox" kind="movie" :item-id="id" @finished="jobDone" />
      <ProbeView v-if="probeInfo && probeInfo.ok !== undefined" :result="probeInfo" />
    </EditorSection>

    <EditorSection id="details" :title="t('content.vod.details')" :description="t('content.vod.detailsHint')">
      <MetaFields />
    </EditorSection>
    <ReprocessDialog v-if="id != null" v-model:open="reprocessOpen" kind="movie" :ids="[id]" @started="onReprocess" />
  </EditorShell>
  <DuplicateDialog v-if="movie.data.value" v-model:open="dupOpen" kind="movie" :item="movie.data.value" />
</template>
