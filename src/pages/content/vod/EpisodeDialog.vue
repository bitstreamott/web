<script setup lang="ts">
import { LoaderCircle } from '@lucide/vue'
import { useForm } from 'vee-validate'
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { toast } from 'vue-sonner'
import { z } from 'zod'
import { seriesApi, vodJobsApi } from '@/api/content'
import type { Episode, EpisodeCreate } from '@/api/types'
import ResponsiveDialog from '@/components/common/ResponsiveDialog.vue'
import FormInput from '@/components/form/FormInput.vue'
import FormSelect from '@/components/form/FormSelect.vue'
import FormSwitch from '@/components/form/FormSwitch.vue'
import FormTextarea from '@/components/form/FormTextarea.vue'
import { Button } from '@/components/ui/button'
import { zodForm } from '@/lib/zod-form'
import ImageField from '../shared/ImageField.vue'
import { toNum, useNodes } from '../shared/lib'
import { jobsToast } from './jobs'
import { NONE } from '../streams/form'

/** Add or edit one episode. Its own form, so it lives in its own component. */
const props = defineProps<{ seriesId: number; episode?: Episode | null; season: number; nextNumber: number }>()
const open = defineModel<boolean>('open', { default: false })
const emit = defineEmits<{ saved: [Episode] }>()
const { t } = useI18n()
const nodes = useNodes()

const schema = z
  .object({
    season_number: z.string().regex(/^\d+$/, 'content.validation.number'),
    episode_number: z.string().regex(/^\d+$/, 'content.validation.number'),
    source_url: z.string().trim().min(1, 'validation.required'),
    duration_min: z.string().regex(/^\d*$/, 'content.validation.number'),
    rating: z.string().regex(/^(10(\.0)?|\d(\.\d)?)?$/, 'content.validation.rating10'),
  })
  .loose()
  .superRefine((v, ctx) => {
    if (v.source_kind === 'url' && !/^https?:\/\//i.test(v.source_url)) ctx.addIssue({ code: 'custom', path: ['source_url'], message: 'content.validation.httpUrl' })
    if (v.source_kind === 'local' && v.storage_node_id === NONE) ctx.addIssue({ code: 'custom', path: ['storage_node_id'], message: 'validation.required' })
  })

const initial = () => ({
  season_number: String(props.episode?.season_number ?? props.season),
  episode_number: String(props.episode?.episode_number ?? props.nextNumber),
  title: props.episode?.title ?? '',
  source_kind: props.episode?.source_kind ?? 'url',
  source_url: props.episode?.source_url ?? '',
  storage_node_id: props.episode?.storage_node_id ? String(props.episode.storage_node_id) : NONE,
  container: props.episode?.container ?? '',
  duration_min: props.episode?.duration_s ? String(Math.round(props.episode.duration_s / 60)) : '',
  plot: props.episode?.plot ?? '',
  poster_url: props.episode?.poster_url ?? '',
  air_date: props.episode?.air_date ?? '',
  rating: props.episode?.rating != null ? String(props.episode.rating) : '',
  direct_source: props.episode?.direct_source === true,
  enabled: props.episode?.enabled !== false,
})
const { values, handleSubmit, resetForm, setFieldValue, isSubmitting } = useForm({ validationSchema: zodForm(schema), initialValues: initial() })

// How players get the file: the same four ways as a movie.
type Mode = 'relay' | 'direct' | 'download' | 'local'
const MODES: Mode[] = ['relay', 'direct', 'download', 'local']
const modeOf = (): Mode => (props.episode?.source_kind === 'local' ? 'local' : props.episode?.direct_source ? 'direct' : 'relay')
const mode = ref<Mode>(modeOf())
const downloadNode = ref(NONE)
watch(open, (v) => {
  if (!v) return
  resetForm({ values: initial() })
  mode.value = modeOf()
  downloadNode.value = NONE
})
function pickMode(m: Mode) {
  mode.value = m
  setFieldValue('source_kind', m === 'local' ? 'local' : 'url')
  setFieldValue('direct_source', m === 'direct')
}
const storageOptions = computed(() => [
  { value: NONE, label: t('content.vod.pickStorage') },
  ...(nodes.data.value ?? []).filter((n) => n.is_storage).map((n) => ({ value: String(n.id), label: n.name || n.hostname })),
])

const submit = handleSubmit(async (v) => {
  if (mode.value === 'download' && downloadNode.value === NONE) {
    toast.error(t('content.vodSource.pickStorage'))
    return
  }
  const body: EpisodeCreate = {
    season_number: Number(v.season_number),
    episode_number: Number(v.episode_number),
    title: (v.title as string).trim(),
    source_kind: v.source_kind as 'url' | 'local',
    source_url: v.source_url.trim(),
    storage_node_id: v.source_kind === 'local' && v.storage_node_id !== NONE ? Number(v.storage_node_id) : null,
    container: (v.container as string).trim(),
    duration_s: toNum(v.duration_min) != null ? Number(v.duration_min) * 60 : null,
    plot: v.plot as string,
    poster_url: (v.poster_url as string).trim(),
    air_date: (v.air_date as string) || null,
    rating: (v.rating) === '' ? null : Number(v.rating),
    enabled: v.enabled !== false,
    direct_source: v.source_kind === 'url' && v.direct_source === true,
  }
  const saved = props.episode ? await seriesApi.updateEpisode(props.episode.id, body) : await seriesApi.createEpisode(props.seriesId, body)
  if (mode.value === 'download') {
    jobsToast(await vodJobsApi.create({ kind: 'episode', ids: [saved.id], action: 'download', storage_node_id: Number(downloadNode.value) }))
  }
  toast.success(t(props.episode ? 'content.series.episodeSaved' : 'content.series.episodeAdded', { n: saved.episode_number }))
  emit('saved', saved)
  open.value = false
})
</script>

<template>
  <ResponsiveDialog v-model:open="open" :title="episode ? t('content.series.editEpisode') : t('content.series.addEpisode')" class="sm:max-w-lg">
    <form id="episode-form" class="flex flex-col gap-4 pb-2" @submit.prevent="submit">
      <div class="grid grid-cols-2 gap-4">
        <FormInput name="season_number" :label="t('content.series.season')" inputmode="numeric" />
        <FormInput name="episode_number" :label="t('content.series.episode')" inputmode="numeric" />
      </div>
      <FormInput name="title" :label="t('content.series.episodeTitle')" />
      <fieldset>
        <legend class="mb-1.5 text-sm font-medium">{{ t('content.vodSource.title') }}</legend>
        <div class="grid grid-cols-2 gap-2">
          <label
            v-for="m in MODES"
            :key="m"
            class="flex min-h-10 cursor-pointer items-center gap-2 rounded-lg border px-3 text-sm has-checked:border-primary has-checked:bg-primary/5 has-focus-visible:ring-3 has-focus-visible:ring-ring/50"
          >
            <input type="radio" name="episode-mode" class="accent-primary" :value="m" :checked="mode === m" @change="pickMode(m)" />
            {{ t(`content.vodSource.${m}.short`) }}
          </label>
        </div>
      </fieldset>
      <FormSelect v-if="values.source_kind === 'local'" name="storage_node_id" :label="t('content.vod.storageNode')" :options="storageOptions" />
      <div v-if="mode === 'download'" class="flex flex-col gap-1.5">
        <label for="ep-download-node" class="text-sm font-medium">{{ t('content.vodSource.download.node') }}</label>
        <select id="ep-download-node" v-model="downloadNode" class="h-11 rounded-lg border border-input bg-card px-3 text-base md:h-9 md:text-sm dark:bg-input/30">
          <option v-for="o in storageOptions" :key="o.value" :value="o.value">{{ o.label }}</option>
        </select>
      </div>
      <FormInput name="source_url" :label="values.source_kind === 'local' ? t('content.vod.filePath') : t('content.vod.fileUrl')" plain />
      <div class="grid grid-cols-2 gap-4">
        <FormInput name="container" :label="t('content.vod.container')" placeholder="mkv" plain />
        <FormInput name="duration_min" :label="t('content.vod.durationMin')" inputmode="numeric" />
      </div>
      <FormTextarea name="plot" :label="t('content.vod.plot')" :rows="2" />
      <ImageField name="poster_url" :label="t('content.series.episodeImage')" shape="wide" />
      <div class="grid grid-cols-2 gap-4">
        <FormInput name="air_date" type="date" :label="t('content.series.airDate')" />
        <FormInput name="rating" :label="t('content.vod.rating')" inputmode="decimal" placeholder="7.5" />
      </div>
      <p v-if="episode?.tmdb_id" class="text-[13px] text-muted-foreground">TMDB: {{ episode.tmdb_id }}</p>
      <FormSwitch name="enabled" :label="t('content.fields.enabled')" />
    </form>
    <template #footer>
      <Button variant="outline" size="lg" @click="open = false">{{ t('common.cancel') }}</Button>
      <Button size="lg" type="submit" form="episode-form" :disabled="isSubmitting">
        <LoaderCircle v-if="isSubmitting" class="animate-spin" />{{ episode ? t('content.actions.save') : t('content.series.addEpisode') }}
      </Button>
    </template>
  </ResponsiveDialog>
</template>
