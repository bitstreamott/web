<script setup lang="ts">
import { useFormContext } from 'vee-validate'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { useFormat } from '@/composables/useFormat'
import DashSelect, { type TrackOption } from './DashSelect.vue'
import { NONE, byBitrate, keepsAllAudio, type AudioTrack, type Quality, type StreamForm } from './form'

/**
 * Video and audio of a DASH or HLS source, side by side: a channel plays one of each (an
 * HLS source keeps every audio until one is chosen). The
 * subtitles found are only listed: channels play without them.
 */
const props = defineProps<{ video: Quality[]; audio: AudioTrack[]; subtitles: AudioTrack[]; index: number; radio?: boolean }>()
const { t, locale } = useI18n()
const fmt = useFormat()
const form = useFormContext<StreamForm>()

// What plays without a choice shows as chosen: the highest quality and the first audio.
const qualities = computed(() => byBitrate(props.video))
const pickedVideo = computed({
  get: () => (qualities.value.find((q) => q.id === form.values.sources?.[props.index]?.variant) ?? qualities.value[0])?.id ?? '',
  set: (v: string) => form.setFieldValue(`sources.${props.index}.variant` as never, v as never),
})
const allAudio = computed(() => keepsAllAudio(form.values.sources?.[props.index]?.url))
const pickedAudio = computed({
  get: () => {
    const id = form.values.sources?.[props.index]?.audio_variant
    if (id === NONE && !props.radio) return NONE
    return (props.audio.find((a) => a.id === id) ?? (allAudio.value ? undefined : props.audio[0]))?.id ?? ''
  },
  set: (v: string) => form.setFieldValue(`sources.${props.index}.audio_variant` as never, v as never),
})
const detail = (codec?: string, kbps?: number) => [codec, kbps ? fmt.bitrate(kbps * 1000) : ''].filter(Boolean).join(', ')

const videoOptions = computed<TrackOption[]>(() =>
  qualities.value.map((q) => ({ id: q.id, label: q.height ? `${q.height}p` : t('content.dash.track', { id: q.id }), detail: detail(q.codec, q.bitrate_kbps) })),
)

function language(code?: string) {
  if (!code || code === 'und') return ''
  try {
    const n = new Intl.DisplayNames([locale.value], { type: 'language' }).of(code) ?? code
    return n.charAt(0).toUpperCase() + n.slice(1)
  } catch {
    return code // not a language code the browser knows
  }
}
const name = (a: AudioTrack) => a.label || language(a.language) || t('content.dash.track', { id: a.id })
const audioOptions = computed<TrackOption[]>(() => [
  ...(allAudio.value ? [{ id: '', label: t('content.dash.audioAll') }] : []),
  ...props.audio.map((a) => ({ id: a.id, label: name(a), detail: detail(a.codec, a.bitrate_kbps) })),
  ...(props.radio ? [] : [{ id: NONE, label: t('content.dash.audioOff') }]),
])
const subtitleOptions = computed<TrackOption[]>(() => [
  { id: '', label: t('content.dash.subtitleOff') },
  ...props.subtitles.map((s) => ({ id: s.id, label: name(s), disabled: true })),
])
</script>

<template>
  <DashSelect v-if="video.length && !radio" v-model="pickedVideo" :label="t('content.dash.video')" :options="videoOptions" />
  <DashSelect v-if="audio.length" v-model="pickedAudio" :label="t('content.dash.audio')" :options="audioOptions" />
  <DashSelect v-if="subtitles.length" model-value="" :label="t('content.dash.subtitle')" :options="subtitleOptions" :title="t('content.dash.subtitleHint')" />
</template>
