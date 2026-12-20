<script setup lang="ts">
import EpisodesDelivery from './EpisodesDelivery.vue'
import ViewersCount from '../shared/ViewersCount.vue'
import { Pencil, Plus, Trash2 } from '@lucide/vue'
import { useMutation, useQuery, useQueryClient } from '@tanstack/vue-query'
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { toast } from 'vue-sonner'
import { seriesApi } from '@/api/content'
import type { Episode, Season } from '@/api/types'
import StatusBadge from '@/components/common/StatusBadge.vue'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { confirm } from '@/composables/useConfirm'
import { useFormat } from '@/composables/useFormat'
import { QK } from '../shared/lib'
import EpisodeDialog from './EpisodeDialog.vue'

/** Seasons as tabs, episodes of the chosen season below. Add, edit and delete both. */
const props = defineProps<{ seriesId: number; seriesName: string }>()
const { t } = useI18n()
const fmt = useFormat()
const qc = useQueryClient()

const seasons = useQuery({ queryKey: computed(() => [QK, 'seasons', props.seriesId]), queryFn: () => seriesApi.seasons(props.seriesId) })
const sorted = computed(() => [...(seasons.data.value ?? [])].sort((a, b) => a.season_number - b.season_number))
const current = ref<number | null>(null)
watch(sorted, (s) => {
  if (current.value == null || !s.some((x) => x.season_number === current.value)) current.value = s[0]?.season_number ?? null
})

const episodes = useQuery({
  queryKey: computed(() => [QK, 'episodes', props.seriesId, current.value]),
  queryFn: () => seriesApi.episodes(props.seriesId, { season_number: current.value!, per_page: 500 }).then((r) => r.data),
  enabled: computed(() => current.value != null),
})
const eps = computed(() => [...(episodes.data.value ?? [])].sort((a, b) => a.episode_number - b.episode_number))
const refresh = () => {
  void qc.invalidateQueries({ queryKey: [QK, 'seasons', props.seriesId] })
  void qc.invalidateQueries({ queryKey: [QK, 'episodes', props.seriesId] })
  void qc.invalidateQueries({ queryKey: [QK, 'series'] })
}

const addSeason = useMutation({
  mutationFn: () => {
    const next = (sorted.value.at(-1)?.season_number ?? 0) + 1
    return seriesApi.createSeason(props.seriesId, { season_number: next, name: t('content.series.seasonN', { n: next }) })
  },
  onSuccess: (s) => {
    toast.success(t('content.series.seasonAdded', { n: s.season_number }))
    current.value = s.season_number
    refresh()
  },
})
async function removeSeason(s: Season) {
  if (
    await confirm({
      title: t('content.series.confirmDeleteSeason', { n: s.season_number }),
      description: t('content.series.confirmDeleteSeasonBody', { count: s.episode_count }, s.episode_count),
      confirmText: t('content.series.deleteSeason'),
      destructive: true,
    })
  ) {
    await seriesApi.removeSeason(s.id)
    toast.success(t('content.series.seasonDeleted', { n: s.season_number }))
    refresh()
  }
}
async function removeEpisode(e: Episode) {
  if (await confirm({ title: t('content.series.confirmDeleteEpisode', { n: e.episode_number }), description: t('content.series.confirmDeleteEpisodeBody'), confirmText: t('content.actions.delete'), destructive: true })) {
    await seriesApi.removeEpisode(e.id)
    toast.success(t('content.series.episodeDeleted', { n: e.episode_number }))
    refresh()
  }
}

const dialog = ref(false)
const editing = ref<Episode | null>(null)
function openEpisode(e: Episode | null) {
  editing.value = e
  dialog.value = true
}
const nextNumber = computed(() => (eps.value.at(-1)?.episode_number ?? 0) + 1)
const seasonName = (s: Season) => s.name || (s.season_number === 0 ? t('content.series.specials') : t('content.series.seasonN', { n: s.season_number }))
</script>

<template>
  <Skeleton v-if="seasons.isPending.value" class="h-24 w-full" />
  <template v-else>
    <div class="flex flex-wrap items-center gap-2" role="tablist" :aria-label="t('content.series.seasons')">
      <button
        v-for="s in sorted"
        :key="s.id"
        type="button"
        role="tab"
        :aria-selected="current === s.season_number"
        :class="[
          'inline-flex h-10 items-center gap-1.5 rounded-lg border px-3 text-sm md:h-8',
          current === s.season_number ? 'border-primary bg-accent font-medium' : 'hover:bg-muted',
        ]"
        @click="current = s.season_number"
      >
        {{ seasonName(s) }} <span class="text-xs text-muted-foreground tabular">{{ fmt.number(s.episode_count) }}</span>
      </button>
      <Button variant="outline" size="sm" :disabled="addSeason.isPending.value" @click="addSeason.mutate()"><Plus /> {{ t('content.series.addSeason') }}</Button>
    </div>

    <EpisodesDelivery v-if="sorted.length" :series-id="seriesId" />
    <p v-if="!sorted.length" class="rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground">{{ t('content.series.noSeasons') }}</p>
    <div v-else role="tabpanel" class="flex flex-col gap-3">
      <div class="flex flex-wrap items-center justify-between gap-2">
        <p class="text-sm text-muted-foreground">{{ t('content.series.episodeCount', { count: eps.length }, eps.length) }}</p>
        <div class="flex gap-2">
          <Button variant="ghost" size="sm" class="text-destructive" @click="removeSeason(sorted.find((s) => s.season_number === current)!)"><Trash2 /> {{ t('content.series.deleteSeason') }}</Button>
          <Button size="sm" @click="openEpisode(null)"><Plus /> {{ t('content.series.addEpisode') }}</Button>
        </div>
      </div>
      <Skeleton v-if="episodes.isPending.value" class="h-20 w-full" />
      <p v-else-if="!eps.length" class="rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground">{{ t('content.series.noEpisodes') }}</p>
      <ul v-else class="divide-y rounded-lg border">
        <li v-for="e in eps" :key="e.id" class="flex items-center gap-3 px-3 py-2 text-sm">
          <span class="w-10 shrink-0 font-mono text-xs text-muted-foreground">E{{ String(e.episode_number).padStart(2, '0') }}</span>
          <span class="min-w-0 flex-1 truncate">{{ e.title || t('content.series.episodeN', { n: e.episode_number }) }}</span>
          <ViewersCount v-if="e.viewers" :n="e.viewers" :target="{ kind: 'episode', id: e.id, name: e.title || t('content.series.episodeN', { n: e.episode_number }) }" />
          <span v-if="e.duration_s" class="hidden text-xs text-muted-foreground tabular sm:inline">{{ fmt.duration(e.duration_s) }}</span>
          <StatusBadge v-if="e.enabled === false" status="disabled" size="sm" />
          <Button variant="ghost" size="icon-sm" :aria-label="t('content.series.editEpisodeN', { n: e.episode_number })" @click="openEpisode(e)"><Pencil /></Button>
          <Button variant="ghost" size="icon-sm" :aria-label="t('content.series.deleteEpisodeN', { n: e.episode_number })" @click="removeEpisode(e)"><Trash2 /></Button>
        </li>
      </ul>
    </div>
  </template>
  <EpisodeDialog v-model:open="dialog" :series-id="seriesId" :episode="editing" :season="current ?? 1" :next-number="nextNumber" @saved="refresh" />
</template>
