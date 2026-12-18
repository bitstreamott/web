<script setup lang="ts">
import { Film, LoaderCircle, SearchCheck, Sparkles } from '@lucide/vue'
import { useMutation, useQuery, useQueryClient } from '@tanstack/vue-query'
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { RouterLink } from 'vue-router'
import { tmdbApi } from '@/api/content'
import type { TmdbKind, TmdbReviewItem } from '@/api/types'
import ResponsiveDialog from '@/components/common/ResponsiveDialog.vue'
import { Button } from '@/components/ui/button'
import { confirm } from '@/composables/useConfirm'
import { QK } from '../shared/lib'
import TmdbError from './TmdbError.vue'

/** Banner plus dialog for automatic TMDB matches that were not sure. */
const props = defineProps<{ kind: TmdbKind }>()
const { t } = useI18n()
const qc = useQueryClient()
const key = computed(() => [QK, 'tmdb-review', props.kind])
const review = useQuery({ queryKey: key, queryFn: () => tmdbApi.review(props.kind), refetchInterval: 60_000, meta: { silent: true } })
const open = ref(false)
const items = computed(() => review.data.value?.data ?? [])
const resolve = useMutation({
  mutationFn: (v: { item: TmdbReviewItem; tmdb: number | null }) => tmdbApi.resolve(v.item.kind, v.item.id, v.tmdb),
  meta: { silent: true },
  onSuccess: () => {
    void review.refetch()
    void qc.invalidateQueries({ queryKey: [QK, props.kind === 'movie' ? 'movies' : 'series'] })
  },
})

// AI review: offered only when AI is on with a key. Polls while a run works.
const ai = useQuery({
  queryKey: [QK, 'tmdb-review-ai'],
  queryFn: tmdbApi.aiReview,
  enabled: computed(() => !!review.data.value?.total || open.value),
  refetchInterval: (q) => (q.state.data?.job?.status === 'running' ? 3000 : false),
  meta: { silent: true },
})
const job = computed(() => ai.data.value?.job ?? null)
const running = computed(() => job.value?.status === 'running')
let wasRunning = false
watch(running, (now) => {
  if (wasRunning && !now) {
    void review.refetch()
    void qc.invalidateQueries({ queryKey: [QK, props.kind === 'movie' ? 'movies' : 'series'] })
  }
  wasRunning = now
})
const startAi = useMutation({
  mutationFn: () => tmdbApi.aiReviewStart(props.kind),
  onSuccess: () => ai.refetch(),
})
async function askAi() {
  const n = review.data.value?.total ?? 0
  if (await confirm({ title: t('content.tmdb.ai.confirmTitle', { count: n }, n), description: t('content.tmdb.ai.confirmBody'), confirmText: t('content.tmdb.ai.start') }))
    startAi.mutate()
}
const pct = (c?: number | null) => (c == null ? '' : `${Math.round(c * 100)}%`)
</script>

<template>
  <div v-if="review.data.value?.total" class="mb-4 flex flex-wrap items-center gap-3 rounded-lg border border-primary/30 bg-primary/5 p-3 text-sm">
    <SearchCheck class="size-4 text-primary" aria-hidden="true" />
    <span class="flex-1">{{ t('content.tmdb.reviewBanner', { count: review.data.value.total }, review.data.value.total) }}</span>
    <Button size="sm" variant="outline" @click="open = true">{{ t('content.tmdb.reviewOpen') }}</Button>
  </div>
  <ResponsiveDialog v-model:open="open" :title="t('content.tmdb.reviewTitle')" :description="t('content.tmdb.reviewHint')" class="sm:max-w-3xl">
    <div class="flex flex-wrap items-center gap-3 rounded-lg border bg-muted/40 p-3 text-sm">
      <Sparkles class="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
      <span class="flex-1" aria-live="polite">
        <template v-if="running && job">{{ t('content.tmdb.ai.running', { done: job.done, total: job.total }) }}</template>
        <template v-else-if="job?.status === 'done'">{{ t('content.tmdb.ai.done', { matched: job.matched, total: job.total }) }}</template>
        <span v-else-if="job?.status === 'failed'" class="text-destructive">{{ t('content.tmdb.ai.failed', { error: job.error ?? '' }) }}</span>
        <template v-else-if="ai.data.value && !ai.data.value.available">
          {{ t('content.tmdb.ai.needsKey') }}
          <RouterLink to="/settings/ai" class="font-medium text-primary underline-offset-4 hover:underline">{{ t('content.tmdb.ai.configure') }}</RouterLink>
        </template>
        <template v-else>{{ t('content.tmdb.ai.hint') }}</template>
      </span>
      <Button size="sm" variant="outline" :disabled="!ai.data.value?.available || running || startAi.isPending.value || !items.length" @click="askAi">
        <LoaderCircle v-if="running" class="animate-spin" /><Sparkles v-else /> {{ t('content.tmdb.ai.start') }}
      </Button>
    </div>
    <TmdbError v-if="startAi.error.value" :error="startAi.error.value" />
    <TmdbError v-if="resolve.error.value" :error="resolve.error.value" />
    <p v-if="!items.length" class="py-6 text-center text-sm text-muted-foreground">{{ t('content.tmdb.reviewDone') }}</p>
    <ul class="flex max-h-[65vh] flex-col gap-4 overflow-y-auto">
      <li v-for="it in items" :key="it.id" class="rounded-lg border p-3">
        <div class="mb-2 flex flex-wrap items-center gap-2">
          <span class="font-medium">{{ it.name }}</span>
          <span v-if="it.year" class="text-muted-foreground">({{ it.year }})</span>
          <Button size="sm" variant="ghost" class="ml-auto" :disabled="resolve.isPending.value" @click="resolve.mutate({ item: it, tmdb: null })">{{ t('content.tmdb.noneOfThese') }}</Button>
        </div>
        <div class="grid grid-cols-1 gap-2 sm:grid-cols-2">
          <button
            v-for="c in it.candidates"
            :key="c.tmdb_id"
            type="button"
            class="flex gap-2 rounded-lg border p-2 text-left hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none disabled:opacity-60"
            :disabled="resolve.isPending.value"
            @click="resolve.mutate({ item: it, tmdb: c.tmdb_id })"
          >
            <span class="grid h-16 w-11 shrink-0 place-items-center overflow-hidden rounded bg-muted">
              <img v-if="c.poster_url" :src="c.poster_url" alt="" class="size-full object-cover" loading="lazy" />
              <Film v-else class="size-4 text-muted-foreground" aria-hidden="true" />
            </span>
            <span class="min-w-0 text-sm">
              <span class="block font-medium">{{ c.title }} <span v-if="c.year" class="font-normal text-muted-foreground">({{ c.year }})</span></span>
              <span class="block text-xs text-muted-foreground">{{ t('content.tmdb.confidence', { pct: pct(c.confidence) }) }}</span>
              <span class="line-clamp-2 text-xs text-muted-foreground">{{ c.overview }}</span>
            </span>
          </button>
        </div>
      </li>
    </ul>
  </ResponsiveDialog>
</template>
