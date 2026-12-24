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
import type { Quality, StreamForm } from './form'

/**
 * A DASH source with several qualities: pick one for this channel, make one channel per
 * quality (sub channels), or send all of them as DASH. Never shown for encrypted sources
 * (the probe refuses those). A saved source opens as one line with its choice.
 */
const props = defineProps<{ list: Quality[]; index: number; streamId?: number; saved?: boolean }>()
const { t } = useI18n()
const fmt = useFormat()
const qc = useQueryClient()
const form = useFormContext<StreamForm>()

const qualities = computed(() => [...props.list].sort((a, b) => (b.bitrate_kbps ?? 0) - (a.bitrate_kbps ?? 0)))
const tag = (q: Quality) => ((q.height ?? 0) >= 2160 ? '4K' : (q.height ?? 0) >= 1080 ? 'FHD' : (q.height ?? 0) >= 720 ? 'HD' : 'SD')
/** FHD, HD, SD; the height when two qualities share a tag. */
const label = (q: Quality) => {
  const same = qualities.value.filter((x) => tag(x) === tag(q)).length > 1
  return same && q.height ? `${tag(q)} ${q.height}p` : tag(q)
}

const choice = ref<'one' | 'sub' | 'all'>(form.values.dash_output === 'all_qualities' ? 'all' : 'one')
const open = ref(!props.saved)
const variant = computed({
  get: () => form.values.sources?.[props.index]?.variant ?? '',
  set: (v: string) => form.setFieldValue(`sources.${props.index}.variant` as never, v as never),
})
watch(choice, (c) => {
  if (c === 'all') form.setFieldValue('dash_output', 'all_qualities')
  else if (form.values.dash_output === 'all_qualities') form.setFieldValue('dash_output', 'off')
})

// This channel keeps its own quality (no variant = best); the others can become sub channels.
const kept = computed(() => qualities.value.find((q) => q.id === variant.value) ?? qualities.value[0])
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
  <div v-if="!open" class="flex items-center gap-2 rounded-lg border bg-muted/40 py-1 pr-1 pl-3 text-[13px]">
    <span class="text-muted-foreground">{{ t('content.dash.quality') }}</span>
    <span class="min-w-0 truncate font-medium">
      <template v-if="choice === 'all'">{{ t('content.dash.all') }}</template>
      <template v-else-if="kept">{{ variant ? '' : `${t('content.dash.best')}: ` }}{{ short(kept) }} <span class="tabular font-normal text-muted-foreground">{{ rate(kept) }}</span></template>
    </span>
    <Button variant="ghost" size="sm" class="ml-auto" @click="open = true">{{ t('content.dash.change', { n: qualities.length }) }}</Button>
  </div>
  <div v-else class="overflow-hidden rounded-lg border text-[13px]">
    <div class="border-b bg-muted/40 p-1.5">
      <div role="radiogroup" :aria-label="t('content.dash.how')" class="flex gap-0.5">
        <label
          v-for="c in (['one', 'sub', 'all'] as const)"
          :key="c"
          :class="[
            'relative flex min-h-10 flex-auto cursor-pointer items-center justify-center rounded-md px-2 text-center leading-tight transition-colors has-focus-visible:ring-3 has-focus-visible:ring-ring/50 md:min-h-7',
            choice === c ? 'bg-background font-medium text-foreground shadow-sm ring-1 ring-border' : 'text-muted-foreground hover:text-foreground',
          ]"
        >
          <input v-model="choice" type="radio" :name="`dash-choice-${index}`" :value="c" class="sr-only" />
          {{ t(`content.dash.${c}`) }}
        </label>
      </div>
    </div>

    <div class="space-y-2 px-3 py-2.5">
      <p class="text-muted-foreground">
        <span class="font-medium text-foreground">{{ t('content.dash.found', { n: qualities.length }) }}</span>
        {{ choice === 'sub' ? t('content.dash.keeps', { quality: kept ? nameLabel(kept) : '' }) : t(`content.dash.${choice}Hint`) }}
      </p>

      <div v-if="choice === 'one'" role="radiogroup" :aria-label="t('content.dash.pick')" class="flex flex-wrap gap-1.5">
        <label
          v-for="q in [null, ...qualities]"
          :key="q?.id ?? ''"
          :title="q ? size(q) : undefined"
          :class="[
            'relative flex min-h-10 cursor-pointer items-center gap-1.5 rounded-md border px-2.5 transition-colors has-focus-visible:ring-3 has-focus-visible:ring-ring/50 md:min-h-8',
            variant === (q?.id ?? '') ? 'border-primary bg-primary/10 font-medium' : 'hover:bg-muted/50',
          ]"
        >
          <input v-model="variant" type="radio" :name="`dash-variant-${index}`" :value="q?.id ?? ''" class="sr-only" />
          {{ q ? short(q) : t('content.dash.best') }}
          <span v-if="q" class="tabular text-xs font-normal text-muted-foreground">{{ rate(q) }}</span>
        </label>
      </div>

      <template v-else-if="choice === 'sub'">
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
      </template>
    </div>
  </div>
</template>
