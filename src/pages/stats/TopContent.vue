<script setup lang="ts">
import { useQuery } from '@tanstack/vue-query'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { statsApi } from '@/api/ops'
import QueryError from '@/components/common/QueryError.vue'
import SkeletonList from '@/components/common/skeletons/SkeletonList.vue'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { useFormat } from '@/composables/useFormat'

/** Top 10 channels, movies or series by traffic or connections since `from` (GET /stats/top). */
const props = defineProps<{ kind: 'live' | 'movie' | 'series'; from: string; metric: 'bytes_out' | 'sessions' }>()
const { t } = useI18n()
const fmt = useFormat()
const q = useQuery({
  queryKey: computed(() => ['stats', 'top', props.from, props.kind, props.metric]),
  queryFn: () => statsApi.top({ from: props.from, subject: 'content', kind: props.kind, metric: props.metric, limit: 10 }),
  meta: { silent: true },
})
const max = computed(() => Math.max(1, ...(q.data.value ?? []).map((x) => x.value ?? 0)))
</script>

<template>
  <Card class="min-w-0">
    <CardHeader>
      <CardTitle>{{ t(`ops.bw.top.${kind}`) }}</CardTitle>
      <CardDescription>{{ t(metric === 'sessions' ? 'ops.bw.topHintSessions' : 'ops.bw.topHint') }}</CardDescription>
    </CardHeader>
    <CardContent>
      <SkeletonList v-if="q.isPending.value" dense :rows="5" />
      <QueryError v-else-if="q.isError.value && !q.data.value" :error="q.error.value" @retry="q.refetch()" />
      <p v-else-if="!q.data.value?.length" class="text-sm text-muted-foreground">{{ t('ops.bw.noData') }}</p>
      <ol v-else class="flex flex-col gap-2">
        <li v-for="(x, i) in q.data.value" :key="x.key" class="grid grid-cols-[1.25rem_1fr_auto] items-center gap-x-2 gap-y-1 text-sm">
          <span class="tabular text-muted-foreground" aria-hidden="true">{{ i + 1 }}</span>
          <span class="min-w-0 truncate" :title="x.label">{{ x.label || `#${x.key}` }}</span>
          <span class="tabular text-muted-foreground">{{ metric === 'sessions' ? fmt.number(x.value ?? 0) : fmt.bytes(x.value ?? 0) }}</span>
          <span class="col-span-3 h-1.5 rounded-full bg-muted" aria-hidden="true">
            <span class="block h-full rounded-full bg-primary" :style="{ width: `${((x.value ?? 0) / max) * 100}%` }" />
          </span>
        </li>
      </ol>
    </CardContent>
  </Card>
</template>
