<script setup lang="ts">
import { LoaderCircle } from '@lucide/vue'
import { useQueryClient } from '@tanstack/vue-query'
import { useFormContext } from 'vee-validate'
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { toast } from 'vue-sonner'
import { streamsApi } from '@/api/content'
import { errorMessage } from '@/api/errors'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { useFormat } from '@/composables/useFormat'
import { QK } from '../shared/lib'
import { byBitrate, type Quality, type StreamForm } from './form'

/** Makes one channel per other quality of a DASH or HLS source (sub channels). Closed it is one button. */
const props = defineProps<{ list: Quality[]; index: number; streamId?: number }>()
const { t } = useI18n()
const fmt = useFormat()
const qc = useQueryClient()
const form = useFormContext<StreamForm>()

const qualities = computed(() => byBitrate(props.list))
const tag = (q: Quality) => ((q.height ?? 0) >= 2160 ? '4K' : (q.height ?? 0) >= 1080 ? 'FHD' : (q.height ?? 0) >= 720 ? 'HD' : 'SD')
/** FHD, HD, SD; the height when two qualities share a tag. */
const label = (q: Quality) => {
  const same = qualities.value.filter((x) => tag(x) === tag(q)).length > 1
  return same && q.height ? `${tag(q)} ${q.height}p` : tag(q)
}

const open = ref(false)

// This channel keeps its own quality (no variant = best); the others can become sub channels.
const kept = computed(() => qualities.value.find((q) => q.id === form.values.sources?.[props.index]?.variant) ?? qualities.value[0])
const others = computed(() => qualities.value.filter((q) => q.id !== kept.value?.id))
const short = (q: Quality) => (q.height ? `${q.height}p` : label(q))
const rate = (q: Quality) => (q.bitrate_kbps ? fmt.bitrate(q.bitrate_kbps * 1000) : '')
const size = (q: Quality) => [q.width ? `${q.width}x${q.height}` : '', q.codec].filter(Boolean).join(' · ')
/** Unique for a channel name: two 1080p get their bitrate too. */
const nameLabel = (q: Quality) =>
  qualities.value.filter((x) => label(x) === label(q)).length > 1 && q.bitrate_kbps ? `${label(q)} ${fmt.number(q.bitrate_kbps / 1000, { maximumFractionDigits: 1 })}M` : label(q)
const picked = ref<string[]>([])
const toCreate = computed(() => others.value.filter((q) => picked.value.includes(q.id)))
const names = ref<Record<string, string>>({})
watch(
  qualities,
  (qs) => {
    const base = (form.values.name ?? '').trim() || t('content.dash.channel')
    names.value = Object.fromEntries(qs.map((q) => [q.id, `${base} ${nameLabel(q)}`]))
    picked.value = qs.map((q) => q.id)
  },
  { immediate: true },
)
const creating = ref(false)
// Also make the new channels this channel's HLS qualities (adaptive_variants).
const adaptive = ref(true)
async function createSubs() {
  if (!props.streamId) return
  creating.value = true
  try {
    const items = toCreate.value.map((q) => ({ name: (names.value[q.id] ?? '').trim() || nameLabel(q), variant: q.id }))
    const made = await streamsApi.subChannels(props.streamId, items, adaptive.value)
    if (adaptive.value) form.resetField('adaptive_variants', { value: made.map((s) => s.id) })
    toast.success(t(adaptive.value ? 'content.dash.subCreatedAdaptive' : 'content.dash.subCreated', { n: made.length }))
    picked.value = [] // a second click must not make them again
    void qc.invalidateQueries({ queryKey: [QK] })
  } catch (e) {
    toast.error(errorMessage(e))
  } finally {
    creating.value = false
  }
}
</script>

<template>
  <Button variant="outline" class="h-10 text-[13px] font-normal md:h-8" :aria-expanded="open" @click="open = !open">{{ t('content.dash.sub') }}</Button>
  <div v-if="open" class="order-last basis-full space-y-2 rounded-lg border px-3 py-2.5 text-[13px]">
    <p class="text-muted-foreground">{{ t('content.dash.keeps', { quality: kept ? nameLabel(kept) : '' }) }}</p>
    <ul class="divide-y rounded-md border">
      <li v-for="q in others" :key="q.id" class="flex items-center gap-2 px-2 py-1">
        <label class="flex min-h-10 shrink-0 cursor-pointer items-center gap-2 md:min-h-7" :title="size(q)">
          <input v-model="picked" type="checkbox" :value="q.id" class="size-4 accent-primary" />
          <span class="w-10 font-medium tabular">{{ short(q) }}</span>
          <span class="tabular hidden w-16 text-xs text-muted-foreground sm:inline">{{ rate(q) }}</span>
        </label>
        <Input v-model="names[q.id]" :disabled="!picked.includes(q.id)" :aria-label="t('content.dash.nameFor', { quality: nameLabel(q) })" class="h-10 min-w-0 flex-1 md:h-7 md:text-[13px]" />
      </li>
    </ul>
    <div class="flex flex-wrap items-center gap-x-3 gap-y-2">
      <label class="flex min-h-10 cursor-pointer items-center gap-2 md:min-h-7" :title="t('content.dash.adaptiveHint')">
        <input v-model="adaptive" type="checkbox" class="size-4 accent-primary" :aria-describedby="`dash-adaptive-${index}`" />
        {{ t('content.dash.adaptive') }}
        <span :id="`dash-adaptive-${index}`" class="sr-only">{{ t('content.dash.adaptiveHint') }}</span>
      </label>
      <div class="ml-auto flex items-center gap-3">
        <span v-if="!streamId" class="text-muted-foreground">{{ t('content.dash.saveFirst') }}</span>
        <Button size="sm" :disabled="!streamId || creating || !toCreate.length" @click="createSubs">
          <LoaderCircle v-if="creating" class="animate-spin" /> {{ t('content.dash.create', { n: toCreate.length }, toCreate.length) }}
        </Button>
      </div>
    </div>
  </div>
</template>
