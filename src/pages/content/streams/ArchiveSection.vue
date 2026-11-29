<script setup lang="ts">
import { Copy, ExternalLink, Play } from '@lucide/vue'
import { useMutation, useQuery } from '@tanstack/vue-query'
import { useFieldValue } from 'vee-validate'
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { toast } from 'vue-sonner'
import { streamsApi } from '@/api/content'
import type { Node } from '@/api/types'
import FormInput from '@/components/form/FormInput.vue'
import FormSelect from '@/components/form/FormSelect.vue'
import FormSwitch from '@/components/form/FormSwitch.vue'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { useFormat } from '@/composables/useFormat'
import { NONE } from './form'
import { QK } from '../shared/lib'

/**
 * TV archive (catch-up): the recording settings (form fields) and, on a saved
 * channel, the stored window with a small player to check a past range.
 */
const props = defineProps<{ streamId: number | null; nodes: Node[]; loading?: boolean }>()
const { t } = useI18n()
const fmt = useFormat()
const enabled = useFieldValue<boolean>('archive_enabled')

const nodeOptions = computed(() => [
  { value: NONE, label: t('content.archive.pickNode') },
  ...props.nodes
    .filter((n) => n.status !== 'disabled')
    .map((n) => {
      const a = n.live?.archive
      const free = a ? t('content.archive.free', { size: fmt.bytes(a.free_bytes) }) : t('content.archive.freeUnknown')
      return { value: String(n.id), label: `${n.name || n.hostname} (${free})` }
    }),
])

const info = useQuery({
  queryKey: computed(() => [QK, 'stream-archive', props.streamId]),
  queryFn: () => streamsApi.archive(props.streamId!),
  enabled: computed(() => props.streamId != null),
  refetchInterval: 30_000,
  meta: { silent: true },
})
const a = computed(() => info.data.value)
const status = computed(() => {
  const x = a.value
  if (!x?.enabled) return t('content.archive.statusOff')
  if (!x.node_online) return t('content.archive.statusNodeOffline')
  if (x.error) return t(`content.archive.err.${x.error}`)
  return x.recording ? t('content.archive.statusRecording') : t('content.archive.statusWaiting')
})

// Preview: the browser picks the time in its own clock; the API gets UTC.
const pad = (n: number) => String(n).padStart(2, '0')
const localInput = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`
const start = ref(localInput(new Date(Date.now() - 30 * 60_000)))
const minutes = ref(10)
const format = ref<'hls' | 'ts'>('hls')
const nativeHls = typeof document !== 'undefined' && !!document.createElement('video').canPlayType('application/vnd.apple.mpegurl')
const preview = useMutation({
  mutationFn: () =>
    streamsApi.archivePreview(props.streamId!, { start: new Date(start.value).toISOString(), minutes: Number(minutes.value) || 10, format: format.value }),
})
async function copy(url: string) {
  await navigator.clipboard.writeText(url)
  toast.success(t('content.archive.copied'))
}
</script>

<template>
  <FormSwitch name="archive_enabled" :label="t('content.archive.toggle')" :description="t('content.archive.toggleHint')" />
  <div v-if="enabled" class="grid grid-cols-1 gap-5 sm:grid-cols-2">
    <FormInput name="archive_days" :label="t('content.archive.days')" :description="t('content.archive.daysHint')" inputmode="numeric" />
    <FormSelect name="archive_node_id" :label="t('content.archive.node')" :description="t('content.archive.nodeHint')" :options="nodeOptions" :loading="loading" />
  </div>

  <div v-if="streamId != null && a?.enabled" class="flex flex-col gap-3 rounded-lg border p-4" aria-live="polite">
    <h3 class="font-medium">{{ t('content.archive.view') }}</h3>
    <dl class="grid grid-cols-1 gap-x-6 gap-y-1 text-sm sm:grid-cols-2">
      <div class="flex gap-2"><dt class="text-muted-foreground">{{ t('content.archive.status') }}</dt><dd>{{ status }}</dd></div>
      <div class="flex gap-2"><dt class="text-muted-foreground">{{ t('content.archive.server') }}</dt><dd>{{ a.node_name || t('content.na') }}</dd></div>
      <div class="flex gap-2">
        <dt class="text-muted-foreground">{{ t('content.archive.window') }}</dt>
        <dd>{{ a.from && a.to ? t('content.archive.range', { from: fmt.dateTime(a.from), to: fmt.dateTime(a.to) }) : t('content.archive.empty') }}</dd>
      </div>
      <div class="flex gap-2"><dt class="text-muted-foreground">{{ t('content.archive.size') }}</dt><dd>{{ fmt.bytes(a.bytes) }}</dd></div>
    </dl>
    <p class="text-[13px] text-muted-foreground">{{ t('content.archive.tzHint', { tz: a.timezone }) }}</p>

    <form v-if="a.from" class="flex flex-wrap items-end gap-3" @submit.prevent="preview.mutate()">
      <div class="flex flex-col gap-1.5">
        <label for="archive-start" class="text-sm font-medium">{{ t('content.archive.start') }}</label>
        <Input id="archive-start" v-model="start" type="datetime-local" class="h-11 md:h-9" />
      </div>
      <div class="flex w-28 flex-col gap-1.5">
        <label for="archive-min" class="text-sm font-medium">{{ t('content.archive.minutes') }}</label>
        <Input id="archive-min" v-model="minutes" type="number" min="1" max="360" inputmode="numeric" class="h-11 md:h-9" />
      </div>
      <div class="flex flex-col gap-1.5">
        <label for="archive-fmt" class="text-sm font-medium">{{ t('content.archive.format') }}</label>
        <select id="archive-fmt" v-model="format" class="h-11 rounded-lg border border-input bg-card px-2 text-sm md:h-9 dark:bg-input/30">
          <option value="hls">HLS (.m3u8)</option>
          <option value="ts">MPEG-TS (.ts)</option>
        </select>
      </div>
      <Button type="submit" class="h-11 md:h-9" :disabled="preview.isPending.value"><Play /> {{ t('content.archive.watch') }}</Button>
    </form>
    <template v-if="preview.data.value">
      <video v-if="preview.data.value.format === 'hls' && nativeHls" :src="preview.data.value.url" controls autoplay class="aspect-video w-full max-w-xl rounded-lg bg-black" />
      <p v-else class="text-[13px] text-muted-foreground">{{ t('content.archive.noPlayer') }}</p>
      <div class="flex flex-wrap gap-2">
        <Button variant="outline" size="sm" @click="copy(preview.data.value.url)"><Copy /> {{ t('content.archive.copy') }}</Button>
        <Button variant="outline" size="sm" as="a" :href="preview.data.value.url" target="_blank" rel="noopener"><ExternalLink /> {{ t('content.archive.open') }}</Button>
      </div>
      <p class="text-[13px] text-muted-foreground">{{ t('content.archive.linkHint') }}</p>
    </template>
  </div>
</template>
