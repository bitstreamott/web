<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { drawFrame, drawLayers, H, W, type Layers, type NoticeFields } from '@/lib/notice-draw'

/** The video as it will look, drawn live. Still when the person asked for less motion. */
const props = defineProps<{ fields: NoticeFields; label: string }>()
const el = ref<HTMLCanvasElement>()
let layers: Layers | undefined
/** The fields the layers were drawn from: the motion must match them. */
let drawn = props.fields
let raf = 0
let turn = 0
const still = matchMedia('(prefers-reduced-motion: reduce)').matches

async function redraw() {
  const mine = ++turn
  const f = { ...props.fields }
  const l = await drawLayers(f)
  if (mine !== turn) return // an older drawing may end later
  layers = l
  drawn = f
  if (still) paint(0)
}
function paint(ms: number) {
  const g = el.value?.getContext('2d')
  if (g && layers) drawFrame(g, layers, drawn, ms / 1000)
}
function loop(ms: number) {
  paint(ms)
  raf = requestAnimationFrame(loop)
}
watch(() => ({ ...props.fields }), redraw)
onMounted(() => {
  void redraw()
  if (!still) raf = requestAnimationFrame(loop)
})
onBeforeUnmount(() => cancelAnimationFrame(raf))
</script>

<template>
  <canvas ref="el" :width="W" :height="H" role="img" :aria-label="label" class="aspect-video w-full rounded-lg border bg-muted" />
</template>
