<script setup lang="ts">
import { LoaderCircle } from '@lucide/vue'
import { useForm } from 'vee-validate'
import { computed, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { toast } from 'vue-sonner'
import { z } from 'zod'
import { seriesApi } from '@/api/content'
import type { Episode, EpisodeCreate } from '@/api/types'
import ResponsiveDialog from '@/components/common/ResponsiveDialog.vue'
import FormInput from '@/components/form/FormInput.vue'
import FormSelect from '@/components/form/FormSelect.vue'
import FormSwitch from '@/components/form/FormSwitch.vue'
import FormTextarea from '@/components/form/FormTextarea.vue'
import { Button } from '@/components/ui/button'
import { zodForm } from '@/lib/zod-form'
import { toNum, useNodes } from '../shared/lib'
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
  enabled: props.episode?.enabled !== false,
})
const { values, handleSubmit, resetForm, isSubmitting } = useForm({ validationSchema: zodForm(schema), initialValues: initial() })
watch(open, (v) => v && resetForm({ values: initial() }))

const kindOptions = computed(() => [
  { value: 'url', label: t('content.vod.sourceUrlKind') },
  { value: 'local', label: t('content.vod.sourceLocalKind') },
])
const storageOptions = computed(() => [
  { value: NONE, label: t('content.vod.pickStorage') },
  ...(nodes.data.value ?? []).filter((n) => n.is_storage).map((n) => ({ value: String(n.id), label: n.name || n.hostname })),
])

const submit = handleSubmit(async (v) => {
  const body: EpisodeCreate = {
    season_number: Number(v.season_number),
    episode_number: Number(v.episode_number),
    title: (v.title as string).trim(),
    source_kind: v.source_kind as 'url' | 'local',
    source_url: v.source_url.trim(),
    storage_node_id: v.source_kind === 'local' && v.storage_node_id !== NONE ? Number(v.storage_node_id) : null,
    container: (v.container as string).trim(),
    duration_s: toNum(v.duration_min) != null ? Number(v.duration_min) * 60 : null,
    plot: (v.plot as string),
    enabled: v.enabled !== false,
    direct_source: false,
  }
  const saved = props.episode ? await seriesApi.updateEpisode(props.episode.id, body) : await seriesApi.createEpisode(props.seriesId, body)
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
      <FormSelect name="source_kind" :label="t('content.vod.sourceKind')" :options="kindOptions" />
      <FormSelect v-if="values.source_kind === 'local'" name="storage_node_id" :label="t('content.vod.storageNode')" :options="storageOptions" />
      <FormInput name="source_url" :label="values.source_kind === 'local' ? t('content.vod.filePath') : t('content.vod.fileUrl')" plain />
      <div class="grid grid-cols-2 gap-4">
        <FormInput name="container" :label="t('content.vod.container')" placeholder="mkv" plain />
        <FormInput name="duration_min" :label="t('content.vod.durationMin')" inputmode="numeric" />
      </div>
      <FormTextarea name="plot" :label="t('content.vod.plot')" :rows="2" />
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
