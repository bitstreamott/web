<script setup lang="ts">
import { CloudDownload, RefreshCw, Wand2 } from '@lucide/vue'
import { useMutation } from '@tanstack/vue-query'
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { toast } from 'vue-sonner'
import { tmdbApi, vodJobsApi } from '@/api/content'
import { errorMessage } from '@/api/errors'
import type { TmdbKind } from '@/api/types'
import { Button } from '@/components/ui/button'
import { useNodes } from '../shared/lib'
import PickDialog from '../shared/PickDialog.vue'
import { jobsToast } from './jobs'
import ReprocessDialog from './ReprocessDialog.vue'

/** Extra bulk buttons for movies and series: TMDB refresh, and for movies reprocess and download to storage. */
const props = defineProps<{ kind: TmdbKind; ids: number[] }>()
const emit = defineEmits<{ done: [] }>()
const { t } = useI18n()
const nodes = useNodes()
const storage = computed(() => (nodes.data.value ?? []).filter((n) => n.is_storage).map((n) => ({ value: n.id, label: n.name || n.hostname })))
const reprocess = ref(false)
const pickNode = ref(false)

const refresh = useMutation({
  mutationFn: () => tmdbApi.refreshMany(props.kind, props.ids),
  meta: { silent: true },
  onSuccess: (r) => {
    toast.success(t('content.tmdb.queued', { count: r.queued }, r.queued))
    emit('done')
  },
  onError: (e) => toast.error(errorMessage(e)),
})
const download = useMutation({
  mutationFn: (node: number) => vodJobsApi.create({ kind: 'movie', ids: props.ids, action: 'download', storage_node_id: node }),
  onSuccess: (r) => {
    jobsToast(r)
    emit('done')
  },
})
</script>

<template>
  <Button variant="outline" size="sm" :disabled="refresh.isPending.value" @click="refresh.mutate()"><RefreshCw /> {{ t('content.tmdb.refresh') }}</Button>
  <template v-if="kind === 'movie'">
    <Button variant="outline" size="sm" @click="reprocess = true"><Wand2 /> {{ t('content.vodJobs.reprocess') }}</Button>
    <Button variant="outline" size="sm" @click="pickNode = true"><CloudDownload /> {{ t('content.vodSource.download.title') }}</Button>
    <ReprocessDialog v-model:open="reprocess" kind="movie" :ids="ids" @started="(r) => { jobsToast(r); emit('done') }" />
    <PickDialog
      v-model:open="pickNode"
      :title="t('content.vodSource.download.title')"
      :description="t('content.vodSource.download.body')"
      :options="storage"
      :confirm-text="t('content.vodSource.download.start')"
      :empty-text="t('content.vodSource.noStorage')"
      @confirm="(v) => v[0] && download.mutate(v[0])"
    />
  </template>
</template>
