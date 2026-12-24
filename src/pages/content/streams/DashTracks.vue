<script setup lang="ts">
import { useFormContext } from 'vee-validate'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import type { AudioTrack, StreamForm } from './form'

/** Audio of a DASH source: all of them, or one. The subtitles found are only listed: channels play without them. */
const props = defineProps<{ audio: AudioTrack[]; subtitles: AudioTrack[]; index: number }>()
const { t, locale } = useI18n()
const form = useFormContext<StreamForm>()

const variant = computed({
  get: () => form.values.sources?.[props.index]?.audio_variant ?? '',
  set: (v: string) => form.setFieldValue(`sources.${props.index}.audio_variant` as never, v as never),
})
function language(code?: string) {
  if (!code || code === 'und') return ''
  try {
    const n = new Intl.DisplayNames([locale.value], { type: 'language' }).of(code) ?? code
    return n.charAt(0).toUpperCase() + n.slice(1)
  } catch {
    return code // not a language code the browser knows
  }
}
const base = (a: AudioTrack) => a.label || language(a.language) || t('content.dash.track', { id: a.id })
/** Two tracks with the same name get the bitrate too, or the id. */
function label(a: AudioTrack) {
  const same = props.audio.filter((x) => base(x) === base(a))
  if (same.length < 2) return base(a)
  const rates = new Set(same.map((x) => x.bitrate_kbps))
  return `${base(a)} (${a.bitrate_kbps && rates.size === same.length ? `${a.bitrate_kbps} kb/s` : a.id})`
}
const subs = computed(() => [...new Set(props.subtitles.map(base))].join(', '))
</script>

<template>
  <div v-if="audio.length > 1 || subtitles.length" class="space-y-2 rounded-lg border px-3 py-2.5 text-[13px]">
    <div v-if="audio.length > 1" class="flex flex-wrap items-center gap-1.5">
      <span :id="`dash-audio-${index}`" class="mr-1 text-muted-foreground">{{ t('content.dash.audio') }}</span>
      <div role="radiogroup" :aria-labelledby="`dash-audio-${index}`" class="flex flex-wrap gap-1.5">
        <label
          v-for="a in [null, ...audio]"
          :key="a?.id ?? ''"
          :title="a?.codec"
          :class="[
            'relative flex min-h-10 cursor-pointer items-center rounded-md border px-2.5 transition-colors has-focus-visible:ring-3 has-focus-visible:ring-ring/50 md:min-h-8',
            variant === (a?.id ?? '') ? 'border-primary bg-primary/10 font-medium' : 'hover:bg-muted/50',
          ]"
        >
          <input v-model="variant" type="radio" :name="`dash-audio-${index}`" :value="a?.id ?? ''" class="sr-only" />
          {{ a ? label(a) : t('content.dash.audioAll') }}
        </label>
      </div>
    </div>
    <p v-if="subtitles.length" class="text-muted-foreground">{{ t('content.dash.subtitles', { list: subs }) }}</p>
  </div>
</template>
