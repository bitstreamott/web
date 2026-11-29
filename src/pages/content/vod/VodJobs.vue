<script setup lang="ts">
import { CircleCheck, CircleX, LoaderCircle } from '@lucide/vue'
import { useQuery } from '@tanstack/vue-query'
import { computed, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { vodJobsApi } from '@/api/content'
import { Progress } from '@/components/ui/progress'
import { useFormat } from '@/composables/useFormat'
import { QK } from '../shared/lib'

/** Latest download or reprocess job of one item. Polls every 2 s while one is queued or running. */
const props = defineProps<{ kind: 'movie' | 'episode'; itemId: number }>()
const emit = defineEmits<{ finished: [] }>()
const { t } = useI18n()
const fmt = useFormat()
const jobs = useQuery({
  queryKey: computed(() => [QK, 'vod-jobs', props.kind, props.itemId]),
  queryFn: () => vodJobsApi.list({ kind: props.kind, item_id: props.itemId, per_page: 1 }),
  refetchInterval: (q) => (q.state.data?.data.some((j) => j.status === 'queued' || j.status === 'running') ? 2000 : false),
  meta: { silent: true },
})
const job = computed(() => jobs.data.value?.data[0])
const active = computed(() => job.value?.status === 'queued' || job.value?.status === 'running')
watch(active, (now, before) => before && !now && emit('finished'))
defineExpose({ refetch: () => jobs.refetch() })
</script>

<template>
  <div v-if="job" class="flex flex-col gap-2 rounded-lg border p-3 text-sm" role="status" aria-live="polite">
    <div class="flex items-center gap-2">
      <LoaderCircle v-if="active" class="size-4 animate-spin text-primary" aria-hidden="true" />
      <CircleCheck v-else-if="job.status === 'done'" class="size-4 text-emerald-600" aria-hidden="true" />
      <CircleX v-else class="size-4 text-destructive" aria-hidden="true" />
      <span class="font-medium">{{ t(`content.vodJobs.action.${job.action}`) }}: {{ t(`content.vodJobs.status.${job.status}`) }}</span>
      <span v-if="active" class="ml-auto tabular text-muted-foreground">{{ job.progress }}%</span>
      <span v-else class="ml-auto text-xs text-muted-foreground">{{ fmt.date(job.finished_at ?? job.created_at) }}</span>
    </div>
    <Progress v-if="active" :model-value="job.progress" />
    <p v-if="job.message" class="text-[13px] text-muted-foreground">{{ job.message }}</p>
  </div>
</template>
