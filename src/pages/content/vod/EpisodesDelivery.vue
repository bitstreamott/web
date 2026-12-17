<script setup lang="ts">
import { LoaderCircle, Truck } from '@lucide/vue'
import { useQueryClient } from '@tanstack/vue-query'
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { toast } from 'vue-sonner'
import { seriesApi, vodJobsApi } from '@/api/content'
import { toolsApi } from '@/api/tools'
import type { Episode } from '@/api/types'
import { Button } from '@/components/ui/button'
import { confirm } from '@/composables/useConfirm'
import { toastError } from '@/api/errors'
import { QK, useNodes } from '../shared/lib'
import { NONE } from '../streams/form'
import { jobsToast } from './jobs'

/** One delivery mode for every episode of a series (files on a storage server stay as they are). */
const props = defineProps<{ seriesId: number }>()
const { t } = useI18n()
const qc = useQueryClient()
const nodes = useNodes()

type Mode = 'relay' | 'direct' | 'download'
const MODES: Mode[] = ['relay', 'direct', 'download']
const mode = ref<Mode>('relay')
const node = ref(NONE)
const busy = ref(false)
const storage = computed(() => (nodes.data.value ?? []).filter((n) => n.is_storage))

async function allEpisodes() {
  const out: Episode[] = []
  for (let page = 1; ; page++) {
    const r = await seriesApi.episodes(props.seriesId, { page, per_page: 500 })
    out.push(...r.data)
    if (out.length >= r.meta.total || !r.data.length) return out
  }
}

async function apply() {
  if (mode.value === 'download' && node.value === NONE) {
    toast.error(t('content.vodSource.pickStorage'))
    return
  }
  if (!(await confirm({ title: t('content.series.deliveryConfirm'), description: t(`content.series.deliveryConfirm_${mode.value}`), confirmText: t('content.series.deliveryApply') })))
    return
  busy.value = true
  try {
    const ids = (await allEpisodes()).filter((e) => e.source_kind === 'url').map((e) => e.id)
    for (let i = 0; i < ids.length; i += 1000) {
      const chunk = ids.slice(i, i + 1000)
      if (mode.value === 'download') jobsToast(await vodJobsApi.create({ kind: 'episode', ids: chunk, action: 'download', storage_node_id: Number(node.value) }))
      else await toolsApi.edit('episode', chunk, { direct_source: mode.value === 'direct' })
    }
    toast.success(t('content.series.deliveryDone', { count: ids.length }, ids.length))
    void qc.invalidateQueries({ queryKey: [QK, 'episodes', props.seriesId] })
  } catch (e) {
    toastError(e)
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <fieldset class="flex flex-col gap-2 rounded-lg border p-3">
    <legend class="px-1 text-sm font-medium">{{ t('content.series.delivery') }}</legend>
    <p class="text-[13px] text-muted-foreground">{{ t('content.series.deliveryHint') }}</p>
    <div class="grid grid-cols-1 gap-2 sm:grid-cols-3">
      <label
        v-for="m in MODES"
        :key="m"
        class="flex cursor-pointer gap-3 rounded-lg border p-3 has-checked:border-primary has-checked:bg-primary/5 has-focus-visible:ring-3 has-focus-visible:ring-ring/50"
      >
        <input v-model="mode" type="radio" name="series-delivery" class="mt-1 accent-primary" :value="m" />
        <span>
          <span class="block text-sm font-medium">{{ t(`content.vodSource.${m}.title`) }}</span>
          <span class="block text-[13px] text-muted-foreground">{{ t(`content.vodSource.${m}.body`) }}</span>
        </span>
      </label>
    </div>
    <div class="flex flex-wrap items-end gap-2">
      <div v-if="mode === 'download'" class="flex flex-col gap-1.5">
        <label for="series-download-node" class="text-sm font-medium">{{ t('content.vodSource.download.node') }}</label>
        <select id="series-download-node" v-model="node" class="h-11 rounded-lg border border-input bg-card px-3 text-base md:h-9 md:text-sm dark:bg-input/30">
          <option :value="NONE">{{ t('content.vod.pickStorage') }}</option>
          <option v-for="n in storage" :key="n.id" :value="String(n.id)">{{ n.name || n.hostname }}</option>
        </select>
      </div>
      <Button variant="outline" :disabled="busy" @click="apply">
        <LoaderCircle v-if="busy" class="animate-spin" /><Truck v-else /> {{ t('content.series.deliveryApply') }}
      </Button>
    </div>
  </fieldset>
</template>
