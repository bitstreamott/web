<script setup lang="ts">
import { ArrowLeft, LoaderCircle, Save } from '@lucide/vue'
import { useElementSize, useMediaQuery } from '@vueuse/core'
import { computed, nextTick, onBeforeUnmount, ref, useTemplateRef, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { RouterLink } from 'vue-router'
import { Button } from '@/components/ui/button'
import { Kbd } from '@/components/ui/kbd'
import { Skeleton } from '@/components/ui/skeleton'
import LoadingRegion from '@/components/common/skeletons/LoadingRegion.vue'

/**
 * Layout for every content editor: back link, title, sticky save bar, section nav on wide screens
 * and an optional side column (live panel). Keyboard: Ctrl+S saves (wired by useEditorGuard).
 */
const props = defineProps<{
  title: string
  backTo: string
  backLabel: string
  /** panel: opens in place of the form (slot "panel", v-model:panel) instead of scrolling to it. */
  sections: { id: string; label: string; panel?: boolean }[]
  dirty: boolean
  saving: boolean
  loading?: boolean
  saveLabel?: string
  /** Nothing saved yet (a "new" form): the save bar must not say "All changes saved". */
  isNew?: boolean
  /** Phones with the reseller bottom bar: the save bar sits above it. */
  aboveBottomNav?: boolean
}>()
const emit = defineEmits<{ save: [] }>()
const panel = defineModel<string>('panel', { default: '' })
const { t } = useI18n()
const isMac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform)

// Desktop: the back link and title stay pinned under the topbar; only the cards scroll.
// Its height feeds --editor-head so the side columns and anchors sit right below it.
const wide = useMediaQuery('(min-width: 768px)')
const head = useTemplateRef<HTMLElement>('head')
const { height: headH } = useElementSize(head, undefined, { box: 'border-box' })
const headPx = computed(() => (wide.value ? Math.round(headH.value) : 0))

// Scroll spy: the section nav follows the section at the top of the screen.
const active = ref('')
const seen = new Map<string, boolean>()
let io: IntersectionObserver | undefined
function observe() {
  io?.disconnect()
  seen.clear()
  if (typeof IntersectionObserver === 'undefined') return
  const topPx = () =>
    parseFloat(getComputedStyle(document.documentElement).fontSize) *
    (parseFloat(getComputedStyle(head.value ?? document.body).getPropertyValue('--sticky-top')) || 3.5)
  io = new IntersectionObserver(
    (entries) => {
      for (const e of entries) seen.set(e.target.id, e.isIntersecting)
      // At the very bottom the last sections can never reach the top band, so pick the last one.
      const atEnd = window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 4
      const ids = props.sections.filter((s) => !s.panel).map((s) => s.id)
      active.value = (atEnd ? ids.at(-1) : ids.find((id) => seen.get(id))) ?? active.value
    },
    { rootMargin: `-${topPx() + headPx.value + 16}px 0px -65% 0px` },
  )
  for (const s of props.sections) {
    const el = document.getElementById(s.id)
    if (el) io.observe(el)
  }
}
watch(
  () => [props.loading, props.sections.map((s) => s.id).join(), headPx.value, panel.value],
  () => nextTick(observe),
  { immediate: true },
)
onBeforeUnmount(() => io?.disconnect())
// The panel runs under <base href="/<code>/">: a plain "#id" link resolves against the base
// and opens the home page. Scroll in place instead.
async function go({ id, panel: opens }: { id: string; panel?: boolean }) {
  if (opens) {
    panel.value = id
    window.scrollTo({ top: 0 })
    return
  }
  if (panel.value) {
    panel.value = ''
    await nextTick()
  }
  active.value = id
  const el = document.getElementById(id)
  el?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  el?.focus({ preventScroll: true })
}
</script>

<template>
  <div :style="{ '--editor-head': `${headPx}px` }">
    <div
      ref="head"
      class="-mx-4 bg-background/90 px-4 backdrop-blur-md supports-[backdrop-filter]:bg-background/75 md:sticky md:top-(--sticky-top,3.5rem) md:z-20 md:-mx-6 md:-mt-6 md:px-6 md:pt-2 lg:-mx-8 lg:px-8"
    >
      <!-- One compact row: back button, title, actions. -->
      <header class="flex min-h-12 items-center gap-2 py-2">
        <Button as-child variant="ghost" size="icon" class="shrink-0" :title="backLabel">
          <RouterLink :to="backTo" :aria-label="backLabel"><ArrowLeft aria-hidden="true" /></RouterLink>
        </Button>
        <div class="flex min-w-0 flex-1 items-center gap-3">
          <Skeleton v-if="loading" class="h-6 w-56" />
          <h1 v-else class="truncate text-lg font-semibold tracking-[-0.01em] md:text-xl">{{ title }}</h1>
          <slot name="meta" />
        </div>
        <div class="flex shrink-0 items-center gap-2"><slot name="actions" /></div>
      </header>
    </div>

    <div
      :class="[
        'grid gap-6',
        !sections.length
          ? ''
          : $slots.aside && !panel
            ? 'lg:grid-cols-[160px_minmax(0,1fr)] xl:grid-cols-[160px_minmax(0,1fr)_360px]'
            : 'lg:grid-cols-[160px_minmax(0,1fr)]',
      ]"
    >
      <!-- No sections (a one card form): no nav column. -->
      <nav v-if="sections.length" :aria-label="t('content.editor.sections')" class="hidden lg:block">
        <ul
          class="sticky top-[calc(var(--sticky-top,3.5rem)+var(--editor-head,0px)+0.5rem)] flex max-h-[calc(100dvh-var(--sticky-top,3.5rem)-var(--editor-head,0px)-5.5rem)] flex-col gap-0.5 overflow-y-auto overscroll-contain text-sm"
        >
          <li v-for="s in sections" :key="s.id">
            <a
              :href="`#${s.id}`"
              :aria-current="(panel || active) === s.id ? 'location' : undefined"
              :class="[
                'block rounded-md px-2.5 py-1.5 hover:bg-muted hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none',
                (panel || active) === s.id ? 'bg-muted font-medium text-foreground' : 'text-muted-foreground',
              ]"
              @click.prevent="go(s)"
              >{{ s.label }}</a
            >
          </li>
        </ul>
      </nav>
      <div v-if="panel" class="min-w-0"><slot name="panel" /></div>
      <!-- Anchored sections stop below the pinned title instead of under it. Hidden, not removed: the form keeps its edits. -->
      <div
        v-show="!panel"
        class="flex min-w-0 flex-col gap-6 [&_[id]]:scroll-mt-[calc(var(--sticky-top,3.5rem)+var(--editor-head,0px)+1rem)]"
      >
        <!-- Same box as EditorSection: title, hint, label + input pairs. -->
        <LoadingRegion v-if="loading" class="flex flex-col gap-6">
          <div v-for="i in 3" :key="i" class="rounded-xl border bg-card p-4 sm:p-6">
            <Skeleton class="h-6 w-40" />
            <Skeleton class="mt-1 h-5 w-72 max-w-full" />
            <div class="mt-5 grid gap-5 sm:grid-cols-2">
              <div v-for="f in 4" :key="f" class="flex flex-col gap-1.5">
                <Skeleton class="h-5 w-28" /><Skeleton class="h-11 rounded-lg md:h-9" />
              </div>
            </div>
          </div>
        </LoadingRegion>
        <slot v-else />
      </div>
      <aside v-if="$slots.aside && !panel" class="min-w-0 lg:col-start-2 xl:col-start-auto">
        <!-- Fixed on wide screens: the side column scrolls on its own and never drifts with the form. -->
        <div
          class="flex flex-col gap-4 xl:sticky xl:top-[calc(var(--sticky-top,3.5rem)+var(--editor-head,0px)+0.5rem)] xl:max-h-[calc(100dvh-var(--sticky-top,3.5rem)-var(--editor-head,0px)-5.5rem)] xl:overflow-y-auto xl:overscroll-contain xl:pr-1"
        >
          <slot name="aside" />
        </div>
      </aside>
    </div>

    <!-- Sticky save bar -->
    <div
      v-show="!panel || dirty"
      :class="aboveBottomNav ? 'bottom-[calc(56px+env(safe-area-inset-bottom))] md:bottom-0' : 'bottom-0'"
      class="sticky z-30 -mx-4 mt-6 -mb-6 border-t bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/80 md:-mx-6 lg:-mx-8"
    >
      <div
        class="flex flex-wrap items-center justify-end gap-2 px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] md:px-6 lg:px-8"
      >
        <p class="mr-auto text-sm text-muted-foreground" aria-live="polite">
          {{
            dirty && !isNew
              ? t('content.editor.unsaved')
              : isNew
                ? t('content.editor.notSavedYet')
                : t('content.editor.allSaved')
          }}
        </p>
        <slot name="footer" />
        <Button size="lg" :disabled="saving || loading" @click="emit('save')">
          <LoaderCircle v-if="saving" class="animate-spin" /><Save v-else />
          {{ saveLabel ?? t('content.actions.save') }}
          <Kbd class="ml-1 hidden bg-primary-foreground/15 text-primary-foreground md:inline-flex"
            >{{ isMac ? '⌘' : 'Ctrl' }} S</Kbd
          >
        </Button>
      </div>
    </div>
  </div>
</template>
