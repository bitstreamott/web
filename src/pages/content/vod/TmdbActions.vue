<script setup lang="ts">
import { LoaderCircle, RefreshCw, Search } from '@lucide/vue'
import { useMutation } from '@tanstack/vue-query'
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { toast } from 'vue-sonner'
import { tmdbApi } from '@/api/content'
import type { Movie, Series, TmdbDetails, TmdbKind } from '@/api/types'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import TmdbError from './TmdbError.vue'
import TmdbPicker from './TmdbPicker.vue'

/** "Find on TMDB" (fills the form, you save) and "Refresh from TMDB" (saved right away). */
const props = defineProps<{ kind: TmdbKind; itemId: number | null; tmdbId?: number | null; status?: string; name: string; year?: string; dirty?: boolean }>()
const emit = defineEmits<{ pick: [TmdbDetails]; refreshed: [Movie | Series] }>()
const { t } = useI18n()
const picker = ref(false)
const refresh = useMutation({
  mutationFn: (): Promise<Movie | Series> => (props.kind === 'movie' ? tmdbApi.refreshMovie(props.itemId!) : tmdbApi.refreshSeries(props.itemId!)),
  meta: { silent: true },
  onSuccess: (item) => {
    emit('refreshed', item)
    toast.success(t('content.tmdb.refreshed'))
  },
})
const canRefresh = computed(() => props.itemId != null && !!props.tmdbId && !props.dirty)
</script>

<template>
  <div class="flex flex-col gap-2">
    <div class="flex flex-wrap items-center gap-2">
      <Button type="button" variant="outline" size="sm" @click="picker = true"><Search /> {{ t('content.tmdb.find') }}</Button>
      <Button v-if="itemId != null && tmdbId" type="button" variant="outline" size="sm" :disabled="!canRefresh || refresh.isPending.value" :title="dirty ? t('content.tmdb.saveFirst') : undefined" @click="refresh.mutate()">
        <LoaderCircle v-if="refresh.isPending.value" class="animate-spin" /><RefreshCw v-else /> {{ t('content.tmdb.refresh') }}
      </Button>
      <Badge v-if="status" variant="outline" class="font-normal">{{ t(`content.tmdb.status.${status}`) }}</Badge>
    </div>
    <TmdbError v-if="refresh.error.value" :error="refresh.error.value" />
    <TmdbPicker v-model:open="picker" :kind="kind" :title="name" :year="year" @pick="(d) => emit('pick', d)" />
  </div>
</template>
