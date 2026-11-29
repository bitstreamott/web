<script setup lang="ts">
import { LoaderCircle } from '@lucide/vue'
import { useQueryClient } from '@tanstack/vue-query'
import { useFormContext } from 'vee-validate'
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { toast } from 'vue-sonner'
import { streamsApi } from '@/api/content'
import { errorMessage } from '@/api/errors'
import type { ProbeResult } from '@/api/types'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { useFormat } from '@/composables/useFormat'
import { QK } from '../shared/lib'
import type { StreamForm } from './form'

/**
 * A DASH source with several qualities: pick one for this channel, make one channel per
 * quality (sub channels), or send all of them as DASH. Never shown for encrypted sources
 * (the probe refuses those).
 */
const props = defineProps<{ result: ProbeResult; index: number; streamId?: number }>()
const { t } = useI18n()
const fmt = useFormat()
const qc = useQueryClient()
const form = useFormContext<StreamForm>()

type Quality = NonNullable<ProbeResult['qualities']>[number]
const qualities = computed(() => [...(props.result.qualities ?? [])].sort((a, b) => (b.bitrate_kbps ?? 0) - (a.bitrate_kbps ?? 0)))
const tag = (q: Quality) => ((q.height ?? 0) >= 2160 ? '4K' : (q.height ?? 0) >= 1080 ? 'FHD' : (q.height ?? 0) >= 720 ? 'HD' : 'SD')
/** FHD, HD, SD; the height when two qualities share a tag. */
const label = (q: Quality) => {
  const same = qualities.value.filter((x) => tag(x) === tag(q)).length > 1
  return same && q.height ? `${tag(q)} ${q.height}p` : tag(q)
}

const choice = ref<'one' | 'sub' | 'all'>(form.values.dash_output === 'all_qualities' ? 'all' : 'one')
const variant = computed({
  get: () => form.values.sources?.[props.index]?.variant ?? '',
  set: (v: string) => form.setFieldValue(`sources.${props.index}.variant` as never, v as never),
})
watch(choice, (c) => {
  if (c === 'all') form.setFieldValue('dash_output', 'all_qualities')
  else if (form.values.dash_output === 'all_qualities') form.setFieldValue('dash_output', 'off')
})

// This channel keeps the best quality (no variant = best); the others become sub channels.
const names = ref<Record<string, string>>({})
watch(
  qualities,
  (qs) => {
    const base = (form.values.name ?? '').trim() || t('content.dash.channel')
    names.value = Object.fromEntries(qs.slice(1).map((q) => [q.id, `${base} ${label(q)}`]))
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
    const items = qualities.value.slice(1).map((q) => ({ name: (names.value[q.id] ?? '').trim() || label(q), variant: q.id }))
    const made = await streamsApi.subChannels(props.streamId, items, adaptive.value)
    if (adaptive.value) form.resetField('adaptive_variants', { value: made.map((s) => s.id) })
    toast.success(t(adaptive.value ? 'content.dash.subCreatedAdaptive' : 'content.dash.subCreated', { n: made.length }))
    void qc.invalidateQueries({ queryKey: [QK] })
  } catch (e) {
    toast.error(errorMessage(e))
  } finally {
    creating.value = false
  }
}
</script>

<template>
  <div class="space-y-3 rounded-lg border p-3 text-sm">
    <p class="font-medium">{{ t('content.dash.found', { n: qualities.length }) }}</p>
    <div class="overflow-x-auto">
      <table class="w-full text-left text-[13px]">
        <thead class="text-muted-foreground">
          <tr>
            <th class="py-1 pr-3 font-normal">{{ t('content.dash.quality') }}</th>
            <th class="py-1 pr-3 font-normal">{{ t('content.probe.resolution') }}</th>
            <th class="py-1 pr-3 font-normal">{{ t('content.fields.bitrate') }}</th>
            <th class="py-1 font-normal">{{ t('content.dash.codec') }}</th>
          </tr>
        </thead>
        <tbody class="tabular">
          <tr v-for="q in qualities" :key="q.id" class="border-t">
            <td class="py-1 pr-3 font-medium">{{ label(q) }}</td>
            <td class="py-1 pr-3">{{ q.width ? `${q.width}x${q.height}` : t('content.na') }}</td>
            <td class="py-1 pr-3">{{ q.bitrate_kbps ? fmt.bitrate(q.bitrate_kbps * 1000) : t('content.na') }}</td>
            <td class="py-1 font-mono text-xs">{{ q.codec || t('content.na') }}</td>
          </tr>
        </tbody>
      </table>
    </div>

    <div role="radiogroup" :aria-label="t('content.dash.how')" class="grid gap-2">
      <label v-for="c in (['one', 'sub', 'all'] as const)" :key="c" :class="['flex cursor-pointer gap-2 rounded-md border p-2.5', choice === c ? 'border-primary bg-accent/50' : 'hover:bg-muted/50']">
        <input v-model="choice" type="radio" :name="`dash-choice-${index}`" :value="c" class="mt-0.5 size-4 accent-primary" />
        <span>
          <span class="block font-medium">{{ t(`content.dash.${c}`) }}</span>
          <span class="block text-[13px] text-muted-foreground">{{ t(`content.dash.${c}Hint`) }}</span>
        </span>
      </label>
    </div>

    <div v-if="choice === 'one'" class="flex flex-col gap-1.5">
      <label :for="`dash-variant-${index}`" class="text-sm font-medium">{{ t('content.dash.pick') }}</label>
      <select :id="`dash-variant-${index}`" v-model="variant" class="h-11 rounded-md border bg-background px-2 md:h-9">
        <option value="">{{ t('content.dash.best') }}</option>
        <option v-for="q in qualities" :key="q.id" :value="q.id">{{ label(q) }}{{ q.width ? ` (${q.width}x${q.height})` : '' }}</option>
      </select>
      <p class="text-[13px] text-muted-foreground">{{ t('content.dash.saveHint') }}</p>
    </div>

    <div v-else-if="choice === 'sub'" class="flex flex-col gap-2">
      <p class="text-[13px] text-muted-foreground">{{ t('content.dash.keeps', { quality: qualities[0] ? label(qualities[0]) : '' }) }}</p>
      <div v-for="q in qualities.slice(1)" :key="q.id" class="flex flex-col gap-1">
        <label :for="`dash-sub-${index}-${q.id}`" class="text-[13px] font-medium">{{ t('content.dash.nameFor', { quality: label(q) }) }}</label>
        <Input :id="`dash-sub-${index}-${q.id}`" v-model="names[q.id]" class="h-11 md:h-9" />
      </div>
      <label class="flex cursor-pointer items-start gap-2 text-sm">
        <input v-model="adaptive" type="checkbox" class="mt-0.5 size-4 accent-primary" />
        <span>
          <span class="block font-medium">{{ t('content.dash.adaptive') }}</span>
          <span class="block text-[13px] text-muted-foreground">{{ t('content.dash.adaptiveHint') }}</span>
        </span>
      </label>
      <p v-if="!streamId" class="text-[13px] text-muted-foreground">{{ t('content.dash.saveFirst') }}</p>
      <div>
        <Button variant="outline" :disabled="!streamId || creating" @click="createSubs">
          <LoaderCircle v-if="creating" class="animate-spin" /> {{ t('content.dash.create', { n: qualities.length - 1 }) }}
        </Button>
      </div>
    </div>

    <p v-else class="text-[13px] text-muted-foreground">{{ t('content.dash.saveHint') }}</p>
  </div>
</template>
