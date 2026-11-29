<script setup lang="ts">
import { Clapperboard, Film, Plus, Trash2 } from '@lucide/vue'
import { useQuery } from '@tanstack/vue-query'
import { useFieldArray } from 'vee-validate'
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { moviesApi, seriesApi } from '@/api/content'
import type { CreatedChannelItem } from '@/api/types'
import FormSwitch from '@/components/form/FormSwitch.vue'
import { Button } from '@/components/ui/button'
import { useFormat } from '@/composables/useFormat'
import { QK, type Option } from '../shared/lib'
import ReorderList from '../shared/ReorderList.vue'
import SearchSelect from '../shared/SearchSelect.vue'
import SkeletonList from '@/components/common/skeletons/SkeletonList.vue'

/** Ordered playlist of a created channel (movies and episodes), bound to the parent form ("items"). */
defineProps<{ error?: string }>()
const { t } = useI18n()
const fmt = useFormat()
const { fields, push, remove, move } = useFieldArray<CreatedChannelItem>('items')
const total = computed(() => fields.value.reduce((s, f) => s + (f.value.duration_s ?? 0), 0))

const movie = ref<number | null>(null)
const findMovies = (q: string) =>
  moviesApi.list({ q, per_page: 20 }).then((r) => r.data.map((m) => ({ value: m.id, label: m.name, hint: m.year ? String(m.year) : undefined, duration: m.duration_s })))
function addMovie(o: Option) {
  push({ movie_id: o.value, episode_id: null, title: o.label, duration_s: (o as Option & { duration?: number | null }).duration ?? null })
  movie.value = null
}

const series = ref<number | null>(null)
const seriesName = ref('')
const findSeries = (q: string) => seriesApi.list({ q, per_page: 20 }).then((r) => r.data.map((s) => ({ value: s.id, label: s.name, hint: s.year ? String(s.year) : undefined })))
const episodes = useQuery({
  queryKey: computed(() => [QK, 'episodes', series.value]),
  queryFn: () => seriesApi.episodes(series.value!, { per_page: 500 }).then((r) => r.data),
  enabled: computed(() => series.value != null),
})
const epTitle = (e: { season_number: number; episode_number: number; title?: string }) =>
  `${seriesName.value} S${String(e.season_number).padStart(2, '0')}E${String(e.episode_number).padStart(2, '0')}${e.title ? ` ${e.title}` : ''}`
function addEpisodes(list: NonNullable<typeof episodes.data.value>) {
  for (const e of list) push({ movie_id: null, episode_id: e.id, title: epTitle(e), duration_s: e.duration_s ?? null })
}
const itemLabel = (i: CreatedChannelItem) => i.title || (i.movie_id ? `#${i.movie_id}` : `#${i.episode_id}`)
</script>

<template>
  <p v-if="error" class="text-[13px] font-medium text-destructive" role="alert">{{ t(error) }}</p>
  <div class="grid grid-cols-1 gap-4 sm:grid-cols-2">
    <div class="flex flex-col gap-1.5">
      <label for="add-movie" class="text-sm font-medium">{{ t('content.created.addMovie') }}</label>
      <SearchSelect id="add-movie" v-model="movie" cache-key="movies" :fetch="findMovies" :placeholder="t('content.created.searchMovies')" @pick="addMovie" />
    </div>
    <div class="flex flex-col gap-1.5">
      <label for="add-series" class="text-sm font-medium">{{ t('content.created.addEpisodes') }}</label>
      <SearchSelect id="add-series" v-model="series" cache-key="series" :fetch="findSeries" :placeholder="t('content.created.searchSeries')" @pick="(o) => (seriesName = o.label)" />
    </div>
  </div>
  <div v-if="series != null" class="rounded-lg border p-3">
    <div class="mb-2 flex items-center justify-between gap-2">
      <p class="text-sm font-medium">{{ t('content.created.episodesOf', { name: seriesName }) }}</p>
      <Button v-if="episodes.data.value?.length" size="sm" variant="outline" @click="addEpisodes(episodes.data.value)"><Plus /> {{ t('content.created.addAll') }}</Button>
    </div>
    <SkeletonList v-if="episodes.isPending.value" dense :rows="4" class="-mx-2" />
    <p v-else-if="!episodes.data.value?.length" class="text-sm text-muted-foreground">{{ t('content.created.noEpisodes') }}</p>
    <ul v-else class="max-h-56 overflow-y-auto">
      <li v-for="e in episodes.data.value" :key="e.id" class="flex items-center justify-between gap-2 border-b py-1 text-sm last:border-0">
        <span class="truncate">{{ epTitle(e) }}</span>
        <Button size="icon-sm" variant="ghost" :aria-label="t('content.created.addOne', { name: epTitle(e) })" @click="addEpisodes([e])"><Plus /></Button>
      </li>
    </ul>
  </div>

  <div class="flex items-center justify-between text-sm">
    <span class="font-medium">{{ t('content.created.playlist', { count: fields.length }, fields.length) }}</span>
    <span class="text-muted-foreground tabular">{{ t('content.created.loopLength', { time: fmt.duration(total) }) }}</span>
  </div>
  <p v-if="!fields.length" class="rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground">{{ t('content.created.emptyPlaylist') }}</p>
  <ReorderList v-else dense :items="fields" :item-key="(f) => f.key" :item-label="(f) => itemLabel(f.value)" @move="move">
    <template #default="{ item: f, index: i }">
      <div class="flex items-center gap-2 pt-0.5 text-sm">
        <Film v-if="f.value.movie_id" class="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
        <Clapperboard v-else class="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
        <span class="min-w-0 flex-1 truncate">{{ itemLabel(f.value) }}</span>
        <span v-if="f.value.duration_s" class="text-xs text-muted-foreground tabular">{{ fmt.duration(f.value.duration_s) }}</span>
        <Button size="icon-sm" variant="ghost" :aria-label="t('content.created.removeItem', { name: itemLabel(f.value) })" @click="remove(i)"><Trash2 /></Button>
      </div>
    </template>
  </ReorderList>
  <FormSwitch name="shuffle" :label="t('content.created.shuffle')" :description="t('content.created.shuffleHint')" />
</template>
