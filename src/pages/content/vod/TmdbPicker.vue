<script setup lang="ts">
import { Film, LoaderCircle, Search } from '@lucide/vue'
import { useMutation } from '@tanstack/vue-query'
import { ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { tmdbApi } from '@/api/content'
import type { TmdbDetails, TmdbKind, TmdbSearchResult } from '@/api/types'
import ResponsiveDialog from '@/components/common/ResponsiveDialog.vue'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import TmdbError from './TmdbError.vue'

/** Search TMDB by title and year, pick a result, get its details in the panel language. */
const props = defineProps<{ kind: TmdbKind; title: string; year?: string }>()
const open = defineModel<boolean>('open', { default: false })
const emit = defineEmits<{ pick: [TmdbDetails] }>()
const { t } = useI18n()
const q = ref('')
const yearQ = ref('')
watch(open, (v) => {
  if (!v) return
  q.value = props.title
  yearQ.value = props.year ?? ''
  if (q.value.trim()) search.mutate()
})

const search = useMutation({
  mutationFn: () => tmdbApi.search(props.kind, q.value.trim(), /^\d{4}$/.test(yearQ.value) ? Number(yearQ.value) : undefined),
  meta: { silent: true },
})
const details = useMutation({
  mutationFn: (r: TmdbSearchResult) => tmdbApi.details(props.kind, r.tmdb_id),
  meta: { silent: true },
  onSuccess: (d) => {
    emit('pick', d)
    open.value = false
  },
})
</script>

<template>
  <ResponsiveDialog v-model:open="open" :title="t('content.tmdb.findTitle')" :description="t('content.tmdb.findHint')" class="sm:max-w-2xl">
    <form class="flex flex-wrap gap-2 py-1" @submit.prevent="q.trim() && search.mutate()">
      <label for="tmdb-q" class="sr-only">{{ t('content.fields.name') }}</label>
      <Input id="tmdb-q" v-model="q" class="h-10 min-w-0 flex-1 md:h-9" :placeholder="t('content.fields.name')" />
      <label for="tmdb-year" class="sr-only">{{ t('content.vod.year') }}</label>
      <Input id="tmdb-year" v-model="yearQ" inputmode="numeric" class="h-10 w-24 md:h-9" :placeholder="t('content.vod.year')" />
      <Button type="submit" class="h-10 md:h-9" :disabled="!q.trim() || search.isPending.value">
        <LoaderCircle v-if="search.isPending.value" class="animate-spin" /><Search v-else /> {{ t('content.tmdb.search') }}
      </Button>
    </form>
    <TmdbError v-if="search.error.value || details.error.value" :error="search.error.value || details.error.value" class="mt-2" />
    <p v-else-if="search.isSuccess.value && !search.data.value?.length" class="py-6 text-center text-sm text-muted-foreground">{{ t('content.tmdb.noResults') }}</p>
    <ul v-if="search.data.value?.length" class="mt-2 flex flex-col gap-1" :aria-label="t('content.tmdb.results')">
      <li v-for="r in search.data.value" :key="r.tmdb_id">
        <button
          type="button"
          class="flex w-full gap-3 rounded-lg p-2 text-left hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none disabled:opacity-60"
          :disabled="details.isPending.value"
          @click="details.mutate(r)"
        >
          <span class="grid h-[72px] w-12 shrink-0 place-items-center overflow-hidden rounded border bg-muted">
            <img v-if="r.poster_url" :src="r.poster_url" alt="" class="size-full object-cover" loading="lazy" />
            <Film v-else class="size-4 text-muted-foreground" aria-hidden="true" />
          </span>
          <span class="min-w-0 flex-1">
            <span class="block font-medium">
              {{ r.title }} <span v-if="r.year" class="font-normal text-muted-foreground">({{ r.year }})</span>
              <LoaderCircle v-if="details.isPending.value && details.variables.value?.tmdb_id === r.tmdb_id" class="ml-1 inline size-3.5 animate-spin" aria-hidden="true" />
            </span>
            <span v-if="r.original_title && r.original_title !== r.title" class="block text-xs text-muted-foreground">{{ r.original_title }}</span>
            <span class="line-clamp-2 text-xs text-muted-foreground">{{ r.overview || t('content.tmdb.noOverview') }}</span>
          </span>
        </button>
      </li>
    </ul>
  </ResponsiveDialog>
</template>
