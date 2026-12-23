<script setup lang="ts">
import { GripHorizontal, LoaderCircle, RotateCw, X } from '@lucide/vue'
import { useDraggable, useWindowSize } from '@vueuse/core'
import type Hls from 'hls.js'
import { computed, onBeforeUnmount, onMounted, ref, useTemplateRef, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { API_BASE, ApiError, authHeaders } from '@/api/client'
import { streamsApi } from '@/api/content'
import { Button } from '@/components/ui/button'
import { playerChannel, type PlayerChannel } from '@/composables/usePlayer'

/**
 * Floating player: the HLS viewers get, fetched through the panel with the
 * user's login on every request. No server address reaches the browser.
 */
const props = defineProps<{ channel: PlayerChannel }>()
const { t, te } = useI18n()

const box = useTemplateRef<HTMLElement>('box')
const handle = useTemplateRef<HTMLElement>('handle')
const video = useTemplateRef<HTMLVideoElement>('video')

// Starts at the bottom right and never leaves the screen.
const WIDTH = 420
const win = useWindowSize()
const { x, y } = useDraggable(box, {
  handle,
  preventDefault: true,
  initialValue: { x: Math.max(8, window.innerWidth - WIDTH - 24), y: Math.max(8, window.innerHeight - 320) },
})
const position = computed(() => ({
  left: `${Math.max(0, Math.min(x.value, win.width.value - (box.value?.offsetWidth ?? WIDTH)))}px`,
  top: `${Math.max(0, Math.min(y.value, win.height.value - (box.value?.offsetHeight ?? 280)))}px`,
}))

const state = ref<'loading' | 'playing' | 'error'>('loading')
const problem = ref('')
let hls: Hls | null = null
let run = 0 // a newer start makes the older ones stop

function stop() {
  run++
  hls?.destroy()
  hls = null
}

function fail(code: string) {
  stop()
  problem.value = t(te(`player.errors.${code}`) ? `player.errors.${code}` : 'player.errors.other')
  state.value = 'error'
}

async function start() {
  stop()
  const mine = run
  state.value = 'loading'
  try {
    const [{ default: Lib }] = await Promise.all([import('hls.js/light'), streamsApi.watch(props.channel.id)])
    if (mine !== run || !video.value) return
    if (!Lib.isSupported()) return fail('unsupported')
    const el = video.value
    const h = new Lib({
      backBufferLength: 30,
      // An on-demand channel may take a while to start.
      manifestLoadPolicy: {
        default: { maxTimeToFirstByteMs: 25_000, maxLoadTimeMs: 30_000, timeoutRetry: null, errorRetry: { maxNumRetry: 5, retryDelayMs: 2000, maxRetryDelayMs: 4000 } },
      },
      xhrSetup: async (xhr, url) => {
        const headers = await authHeaders()
        xhr.open('GET', url, true)
        for (const [k, v] of Object.entries(headers)) xhr.setRequestHeader(k, v)
      },
    })
    hls = h
    let recovered = false
    h.on(Lib.Events.ERROR, (_e, d) => {
      if (mine !== run) return
      if (d.response?.code === 409) return fail('watch_ended')
      if (!d.fatal) return
      if (d.type === Lib.ErrorTypes.MEDIA_ERROR) {
        if (d.details === Lib.ErrorDetails.MANIFEST_INCOMPATIBLE_CODECS_ERROR || d.details === Lib.ErrorDetails.BUFFER_ADD_CODEC_ERROR || recovered) return fail('codec')
        recovered = true
        return h.recoverMediaError()
      }
      fail('stream_unavailable')
    })
    h.on(Lib.Events.MANIFEST_PARSED, () => {
      // Sound needs a click on the page; the one that opened the player usually counts.
      el.play().catch(() => {
        el.muted = true
        void el.play().catch(() => {})
      })
    })
    h.loadSource(new URL(`${API_BASE}/streams/${props.channel.id}/watch/index.m3u8`, window.location.origin).href)
    h.attachMedia(el)
  } catch (e) {
    if (mine === run) fail(e instanceof ApiError ? e.code : 'other')
  }
}

onMounted(start)
watch(() => props.channel.id, start)
onBeforeUnmount(stop)
</script>

<template>
  <section
    ref="box"
    :style="position"
    :aria-label="t('player.title', { name: channel.name })"
    class="fixed z-40 flex w-[420px] max-w-[100vw] min-w-64 resize-x flex-col overflow-hidden rounded-xl border bg-card shadow-xl"
  >
    <header class="flex h-10 shrink-0 items-center gap-1 pr-1 pl-3">
      <div ref="handle" class="flex min-w-0 flex-1 cursor-move touch-none items-center gap-2 select-none">
        <GripHorizontal class="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
        <span class="truncate text-sm font-medium" :title="channel.name">{{ channel.name }}</span>
      </div>
      <Button variant="ghost" size="icon-sm" class="max-md:size-10" :aria-label="t('player.reload')" :title="t('player.reload')" @click="start"><RotateCw /></Button>
      <Button variant="ghost" size="icon-sm" class="max-md:size-10" :aria-label="t('player.close')" :title="t('player.close')" @click="playerChannel = null"><X /></Button>
    </header>
    <div class="relative aspect-video bg-black">
      <video ref="video" class="size-full" controls playsinline @playing="state = 'playing'" @waiting="state === 'playing' && (state = 'loading')" />
      <div v-if="state === 'loading'" role="status" class="pointer-events-none absolute inset-0 grid place-content-center justify-items-center gap-2 text-sm text-white">
        <LoaderCircle class="size-6 animate-spin" aria-hidden="true" />
        {{ t('player.loading') }}
      </div>
      <div v-else-if="state === 'error'" role="alert" class="absolute inset-0 grid place-content-center justify-items-center gap-3 bg-black/80 p-6 text-center text-sm text-white">
        {{ problem }}
        <Button size="sm" variant="secondary" @click="start">{{ t('player.retry') }}</Button>
      </div>
    </div>
  </section>
</template>
