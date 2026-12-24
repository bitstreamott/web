<script setup lang="ts">
import { Copy, EllipsisVertical, Power, Trash2 } from '@lucide/vue'
import { useQuery, useQueryClient } from '@tanstack/vue-query'
import { useForm } from 'vee-validate'
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute, useRouter } from 'vue-router'
import { toast } from 'vue-sonner'
import { seriesApi } from '@/api/content'
import type { Series, SeriesCreate, TmdbDetails } from '@/api/types'
import FormInput from '@/components/form/FormInput.vue'
import FormEntityPicker from '@/components/form/FormEntityPicker.vue'
import { Button } from '@/components/ui/button'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { confirm } from '@/composables/useConfirm'
import { useServerForm } from '@/composables/useServerForm'
import { zodForm } from '@/lib/zod-form'
import AdultField from '../shared/AdultField.vue'
import EditorSection from '../shared/EditorSection.vue'
import DuplicateDialog from '../shared/DuplicateDialog.vue'
import EditorShell from '../shared/EditorShell.vue'
import ImageField from '../shared/ImageField.vue'
import { QK, useCategories, useCategoryCreate, useEditorGuard } from '../shared/lib'
import { NONE } from '../streams/form'
import BouquetsField from '../shared/BouquetsField.vue'
import FieldToggle from '../shared/FieldToggle.vue'
import NodesField from '../shared/NodesField.vue'
import TmdbActions from './TmdbActions.vue'
import MetaFields from './MetaFields.vue'
import SeasonsManager from './SeasonsManager.vue'
import { seriesBody, seriesSchema, tmdbValues, toSeriesForm, type SeriesForm } from './vodForm'

const route = useRoute()
const router = useRouter()
const { t } = useI18n()
const qc = useQueryClient()
const dupOpen = ref(false)
const id = computed(() => (route.params.id === 'new' ? null : Number(route.params.id)))
const series = useQuery({ queryKey: computed(() => [QK, 'serie', id.value]), queryFn: () => seriesApi.get(id.value!), enabled: computed(() => id.value != null) })
const categories = useCategories('series')
const newCategory = useCategoryCreate('series')
const categoryOptions = computed(() => [{ value: NONE, label: t('content.categories.none') }, ...(categories.data.value ?? []).map((c) => ({ value: String(c.id), label: c.name }))])

const { values, meta, resetForm, handleSubmit, isSubmitting, setFieldValue } = useForm<SeriesForm>({ validationSchema: zodForm(seriesSchema), initialValues: toSeriesForm() })
useServerForm(() => series.data.value, () => meta.value.dirty, (s) => resetForm({ values: toSeriesForm(s) }), () => id.value)
watch(id, (v) => v == null && resetForm({ values: toSeriesForm() }))

const save = handleSubmit(
  async (v) => {
    const isNew = id.value == null
    const body = seriesBody(v) as SeriesCreate
    const saved = isNew ? await seriesApi.create(body) : await seriesApi.update(id.value, body)
    await bouquetsField.value?.save(saved.id)
    resetForm({ values: toSeriesForm(saved) })
    qc.setQueryData([QK, 'serie', saved.id], saved)
    void qc.invalidateQueries({ queryKey: [QK, 'series'] })
    toast.success(t(isNew ? 'content.series.createdToast' : 'content.editor.saved', { name: saved.name }))
    if (isNew) await router.replace(`/series/${saved.id}#seasons`)
  },
  () => toast.error(t('content.editor.fixErrors')),
)
useEditorGuard(computed(() => meta.value.dirty), save)

const bouquetsField = ref<{ save: (id: number) => Promise<void> } | null>(null)
function applyTmdb(d: TmdbDetails) {
  for (const [k, v] of Object.entries(tmdbValues(d, values, 'series'))) setFieldValue(k as keyof SeriesForm, v as never)
}
function refreshed(s: Series) {
  resetForm({ values: toSeriesForm(s) })
  qc.setQueryData([QK, 'serie', s.id], s)
  void qc.invalidateQueries({ queryKey: [QK] })
}

async function remove() {
  const s = series.data.value
  if (!s) return
  if (await confirm({ title: t('content.series.confirmDelete', { name: s.name }), description: t('content.series.confirmDeleteBody', { count: s.episode_count }, s.episode_count), confirmText: t('content.actions.delete'), destructive: true })) {
    await seriesApi.remove(s.id)
    resetForm({ values })
    toast.success(t('content.editor.deleted', { name: s.name }))
    void qc.invalidateQueries({ queryKey: [QK, 'series'] })
    await router.push('/series')
  }
}
const sections = computed(() => [
  { id: 'basics', label: t('content.editor.basics') },
  { id: 'seasons', label: t('content.series.seasons') },
  { id: 'details', label: t('content.vod.details') },
])
</script>

<template>
  <EditorShell
    :is-new="id == null"
    :title="id == null ? t('content.series.new') : values.name || series.data.value?.name || ''"
    back-to="/series"
    :back-label="t('content.series.back')"
    :sections="sections"
    :dirty="meta.dirty"
    :saving="isSubmitting"
    :loading="id != null && series.isPending.value"
    :save-label="id == null ? t('content.series.create') : undefined"
    @save="save"
  >
    <template #actions>
      <Button v-if="id != null && series.data.value" variant="outline" :aria-label="t('content.actions.duplicate')" @click="dupOpen = true"><Copy /> <span class="hidden sm:inline">{{ t('content.actions.duplicate') }}</span></Button>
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
      <TmdbActions kind="series" :item-id="id" :tmdb-id="series.data.value?.tmdb_id" :status="series.data.value?.tmdb_status" :name="values.name" :year="values.year" :dirty="meta.dirty" @pick="applyTmdb" @refreshed="(s) => refreshed(s as Series)" />
      <ImageField name="cover_url" :label="t('content.series.cover')" shape="poster" />
      <div class="max-w-xs"><FormInput name="episode_run_time" :label="t('content.series.runTime')" inputmode="numeric" /></div>
      <BouquetsField ref="bouquetsField" kind="series" :item-id="id" />
      <NodesField :label="t('content.vod.servers')" :hint="t('content.vod.serversHintSeries')" />
    </EditorSection>
    <EditorSection id="seasons" :title="t('content.series.seasons')" :description="t('content.series.seasonsHint')">
      <SeasonsManager v-if="id != null" :series-id="id" :series-name="values.name" />
      <p v-else class="rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground">{{ t('content.series.saveFirst') }}</p>
    </EditorSection>
    <EditorSection id="details" :title="t('content.vod.details')" :description="t('content.vod.detailsHint')">
      <MetaFields />
    </EditorSection>
  </EditorShell>
  <DuplicateDialog v-if="series.data.value" v-model:open="dupOpen" kind="series" :item="series.data.value" />
</template>
