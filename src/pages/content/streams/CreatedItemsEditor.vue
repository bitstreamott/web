<script setup lang="ts">
import { Clapperboard, Film, ListChecks, Plus, Trash2 } from '@lucide/vue'
import { useQuery } from '@tanstack/vue-query'
import { useFieldArray } from 'vee-validate'
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { createdChannelsApi, moviesApi, seriesApi } from '@/api/content'
import type { CreatedChannelItem, CreatedChannelPrecheckItem } from '@/api/types'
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

/** Precheck: probes the items on a server and lists what would break the 24/7 channel. It never blocks a save. */
const check = ref<{ items: CreatedChannelPrecheckItem[]; total_duration_ms: number } | null>(null)
const checking = ref(false)
const checkError = ref(false)
async function precheck(refresh = false) {
  checking.value = true
  checkError.value = false
  try {
    check.value = await createdChannelsApi.precheck(
      fields.value.map((f) => ({ movie_id: f.value.movie_id ?? null, episode_id: f.value.episode_id ?? null })),
      refresh,
    )
  } catch {
    checkError.value = true
  } finally {
    checking.value = false
  }
}
const problems = computed(() => check.value?.items.filter((i) => i.issue) ?? [])
const fmtSize = (i: CreatedChannelPrecheckItem) => (i.width ? `${i.width}x${i.height}` : '')
const fmtVideo = (i: CreatedChannelPrecheckItem) => [i.video_codec, fmtSize(i)].filter(Boolean).join(' ')
const fmtAudio = (i: CreatedChannelPrecheckItem) => [i.audio_codec, i.channels ? `${i.channels} ch` : '', i.sample_rate ? `${i.sample_rate / 1000} kHz` : ''].filter(Boolean).join(' ')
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
  <div v-if="fields.length" class="flex flex-col gap-2 rounded-lg border p-3">
    <div class="flex flex-wrap items-center justify-between gap-2">
      <div>
        <p class="text-sm font-medium">{{ t('content.created.precheck') }}</p>
        <p class="text-xs text-muted-foreground">{{ t('content.created.precheckHint') }}</p>
      </div>
      <div class="flex gap-2">
        <Button v-if="check" size="sm" variant="ghost" :disabled="checking" @click="precheck(true)">{{ t('content.created.precheckAgain') }}</Button>
        <Button size="sm" variant="outline" :disabled="checking" @click="precheck()"><ListChecks /> {{ checking ? t('content.created.prechecking') : t('content.created.precheckRun') }}</Button>
      </div>
    </div>
    <p v-if="checkError" class="text-sm text-destructive" role="alert">{{ t('content.created.precheckFailed') }}</p>
    <template v-if="check && !checking">
      <p class="text-sm" role="status" :class="problems.length ? 'text-warning-foreground dark:text-warning' : 'text-success'">
        {{ problems.length ? t('content.created.precheckProblems', { n: problems.length }, problems.length) : t('content.created.precheckOk') }}
        <span class="text-muted-foreground tabular">{{ t('content.created.loopLength', { time: fmt.duration(Math.round(check.total_duration_ms / 1000)) }) }}</span>
      </p>
      <div class="max-h-72 overflow-auto">
        <table class="w-full text-xs">
          <thead class="text-left text-muted-foreground">
            <tr>
              <th class="py-1 pr-2 font-medium">{{ t('content.created.colItem') }}</th>
              <th class="py-1 pr-2 font-medium">{{ t('content.created.colLength') }}</th>
              <th class="py-1 pr-2 font-medium">{{ t('content.created.colVideo') }}</th>
              <th class="py-1 pr-2 font-medium">{{ t('content.created.colAudio') }}</th>
              <th class="py-1 font-medium">{{ t('content.created.colResult') }}</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="(it, i) in check.items" :key="i" class="border-t" :class="it.issue ? 'bg-warning/10' : ''">
              <td class="max-w-56 truncate py-1 pr-2">{{ it.title || `#${it.movie_id ?? it.episode_id}` }}</td>
              <td class="py-1 pr-2 tabular">{{ it.duration_ms ? fmt.duration(Math.round(it.duration_ms / 1000)) : '-' }}</td>
              <td class="py-1 pr-2">{{ fmtVideo(it) || '-' }}</td>
              <td class="py-1 pr-2">{{ fmtAudio(it) || '-' }}</td>
              <td class="py-1" :title="it.error || undefined">{{ t(`content.created.issue.${it.issue || 'ok'}`) }}</td>
            </tr>
          </tbody>
        </table>
      </div>
    </template>
  </div>
  <FormSwitch name="shuffle" :label="t('content.created.shuffle')" :description="t('content.created.shuffleHint')" />
</template>
