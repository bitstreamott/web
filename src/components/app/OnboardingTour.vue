<script setup lang="ts">
import { onKeyStroke, useEventListener } from '@vueuse/core'
import { X } from '@lucide/vue'
import { computed, nextTick, ref, useId, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'
import { Button } from '@/components/ui/button'
import { useSidebar } from '@/components/ui/sidebar'
import { endTour, findTarget, tour } from '@/composables/useTour'

/**
 * Lightweight spotlight tour (no library). A cut-out highlights the target, a card explains it.
 * Keyboard: Right/Enter next, Left back, Esc skip. Focus moves into the card and back when it ends.
 * The desktop sidebar opens for the tour, so menu steps point at labels, not bare icons.
 * Must render inside SidebarProvider.
 */
const { t } = useI18n()
const router = useRouter()
const sidebar = useSidebar()
const titleId = useId()
const card = ref<HTMLElement | null>(null)
const rect = ref<DOMRect | null>(null)
let returnFocus: HTMLElement | null = null

const step = computed(() => tour.steps.value[tour.index.value])
const isLast = computed(() => tour.index.value === tour.steps.value.length - 1)

function measure() {
  const el = step.value ? findTarget(step.value.target) : null
  rect.value = el?.getBoundingClientRect() ?? null
}

watch(
  [tour.active, tour.index],
  async ([active]) => {
    if (!active) {
      returnFocus?.focus()
      return
    }
    returnFocus ??= document.activeElement as HTMLElement | null
    if (!sidebar.isMobile.value && !sidebar.open.value) {
      sidebar.setOpen(true) // the transitionend listener below measures again when it has widened
    }
    findTarget(step.value?.target ?? '')?.scrollIntoView({ block: 'center', behavior: 'smooth' })
    await nextTick()
    measure()
    card.value?.focus()
  },
  { flush: 'post' },
)

useEventListener(window, 'resize', measure)
useEventListener(window, 'transitionend', () => tour.active.value && measure(), { capture: true, passive: true })
useEventListener(window, 'scroll', measure, { capture: true, passive: true })

function next() {
  const to = step.value?.to
  if (isLast.value) {
    endTour()
    if (to) void router.push(to)
  } else tour.index.value++
}
const textKey = computed(() => `tour.${tour.role.value}.${step.value?.key ?? step.value?.target}`)
function back() {
  if (tour.index.value > 0) tour.index.value--
}
onKeyStroke('Escape', () => tour.active.value && endTour())
onKeyStroke('ArrowRight', () => tour.active.value && next())
onKeyStroke('ArrowLeft', () => tour.active.value && back())

const PAD = 6
const spot = computed(() => {
  const r = rect.value
  if (!r) return null
  return { top: r.top - PAD, left: r.left - PAD, width: r.width + PAD * 2, height: r.height + PAD * 2 }
})

/** Card goes right of tall/left-side targets (sidebar), below others, and is kept on screen. */
const cardStyle = computed(() => {
  const s = spot.value
  const W = Math.min(320, window.innerWidth - 24)
  if (!s) return { top: '50%', left: '50%', transform: 'translate(-50%,-50%)', width: `${W}px` }
  const vw = window.innerWidth
  const vh = window.innerHeight
  const clampX = (x: number) => Math.max(12, Math.min(x, vw - W - 12))
  // Targets in the left column (sidebar) or tall ones get the card on their right.
  if (s.left + s.width + W + 16 < vw && (s.height > 120 || s.left + s.width < vw * 0.3)) {
    // A tall target (the whole sidebar) starts at the top: aligning to it would cover
    // the page title, so the card sits in the middle of the screen instead.
    const top = s.height > 120 ? vh / 2 - 100 : s.top
    return { top: `${Math.max(12, Math.min(top, vh - 220))}px`, left: `${s.left + s.width + 12}px`, width: `${W}px` }
  }
  const below = s.top + s.height + 12
  if (below + 200 < vh) return { top: `${below}px`, left: `${clampX(s.left)}px`, width: `${W}px` }
  return { top: `${Math.max(12, s.top - 212)}px`, left: `${clampX(s.left)}px`, width: `${W}px` }
})
</script>

<template>
  <Teleport to="body">
    <div v-if="tour.active.value && step" class="fixed inset-0 z-[100]">
      <!-- Click outside the card skips the tour. The spotlight box-shadow dims the rest of the page. -->
      <div class="absolute inset-0" :class="!spot && 'bg-black/50'" @click="endTour()" />
      <div
        v-if="spot"
        class="pointer-events-none absolute rounded-xl ring-2 ring-primary transition-all duration-200 ease-out"
        :style="{
          top: `${spot.top}px`,
          left: `${spot.left}px`,
          width: `${spot.width}px`,
          height: `${spot.height}px`,
          boxShadow: '0 0 0 9999px rgb(0 0 0 / 0.55)',
        }"
      />
      <div
        ref="card"
        role="dialog"
        aria-modal="true"
        :aria-labelledby="titleId"
        tabindex="-1"
        class="absolute rounded-xl border bg-popover p-4 text-popover-foreground shadow-xl outline-none"
        :style="cardStyle"
      >
        <div class="mb-1 flex items-start justify-between gap-2">
          <p class="text-xs font-medium text-muted-foreground tabular">
            {{ t('tour.stepOf', { step: tour.index.value + 1, total: tour.steps.value.length }) }}
          </p>
          <button
            type="button"
            class="-mt-1 -mr-1 grid size-7 place-items-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"
            :aria-label="t('tour.skip')"
            @click="endTour()"
          >
            <X class="size-4" />
          </button>
        </div>
        <h2 :id="titleId" class="text-[15px] font-semibold">{{ t(`${textKey}.title`) }}</h2>
        <p class="mt-1 text-sm text-muted-foreground">{{ t(`${textKey}.body`) }}</p>
        <div class="mt-4 flex flex-wrap items-center justify-between gap-2">
          <Button v-if="!isLast" variant="ghost" size="sm" @click="endTour()">{{ t('tour.skip') }}</Button>
          <Button v-else-if="step.to" variant="ghost" size="sm" @click="endTour()">{{ t('tour.later') }}</Button>
          <span v-else />
          <div class="ml-auto flex gap-2">
            <Button v-if="tour.index.value > 0" variant="outline" size="sm" @click="back">{{ t('common.back') }}</Button>
            <Button size="sm" @click="next">{{ isLast ? (step.to ? t(`${textKey}.action`) : t('tour.finish')) : t('common.next') }}</Button>
          </div>
        </div>
      </div>
    </div>
  </Teleport>
</template>
