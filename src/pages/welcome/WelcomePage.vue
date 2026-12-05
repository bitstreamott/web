<script setup lang="ts">
import { onKeyStroke, usePreferredReducedMotion, useSwipe, useTitle } from '@vueuse/core'
import { ArrowLeft, ArrowRight, Check, ExternalLink } from '@lucide/vue'
import { computed, onMounted, ref, useTemplateRef } from 'vue'
import { useI18n } from 'vue-i18n'
import { RouterLink, useRouter } from 'vue-router'
import PreferenceMenus from '@/components/app/PreferenceMenus.vue'
import LandscapeArt from '@/components/auth/LandscapeArt.vue'
import BrandLogo from '@/components/brand/BrandLogo.vue'
import { Button } from '@/components/ui/button'
import { markWelcomeSeen } from '@/composables/useWelcome'
import { docsLink } from '@/config/docs'
import WelcomeIllustration, { type WelcomeArt } from './WelcomeIllustration.vue'

/**
 * Welcome slides, shown once after the first setup and from the user menu.
 * Lives outside the app layout so the onboarding tour cannot start on top of it;
 * "Get started" goes to the dashboard, where the tour starts on its own the first time.
 * Keys: Left/Right change steps. Swipe on touch. Focus moves to each step's heading.
 */
interface Step {
  id: WelcomeArt
  facts: string[]
  /** Facts that are not in the product yet. Shown as "coming soon", never as done. */
  soon?: string[]
  docs?: { key: string; path: string }[]
}

const STEPS: Step[] = [
  {
    id: 'security',
    facts: ['argon', 'twofa', 'sessions', 'keys', 'block', 'audit', 'root', 'https'],
    docs: [
      { key: 'security', path: '/explanation/security' },
      { key: 'cloudflare', path: '/guides/cloudflare-https' },
      { key: 'apiKeys', path: '/guides/api-keys' },
    ],
  },
  {
    id: 'protocols',
    facts: ['formats', 'ffmpeg', 'fast', 'fallback', 'llod'],
    docs: [
      { key: 'engine', path: '/explanation/stream-engine' },
      { key: 'fallback', path: '/guides/fallback-sources' },
      { key: 'dash', path: '/guides/dash' },
    ],
  },
  {
    id: 'performance',
    facts: ['global', 'slots', 'queues', 'memory'],
    docs: [
      { key: 'architecture', path: '/explanation/architecture' },
      { key: 'tuning', path: '/guides/tuning' },
    ],
  },
  {
    id: 'improvements',
    facts: ['main', 'proxy', 'theft', 'archive', 'dash', 'roles', 'probe', 'scale'],
    docs: [
      { key: 'improvements', path: '/explanation/improvements' },
      { key: 'serverTree', path: '/guides/server-tree' },
      { key: 'ai', path: '/guides/ai' },
    ],
  },
  {
    id: 'ease',
    facts: ['wizard', 'tour', 'words', 'docs'],
    docs: [
      { key: 'install', path: '/tutorials/install' },
      { key: 'firstChannel', path: '/tutorials/first-channel' },
    ],
  },
  {
    id: 'modules',
    facts: ['adds', 'hooks', 'isolated', 'signed'],
    docs: [
      { key: 'modules', path: '/reference/modules' },
      { key: 'firstModule', path: '/guides/first-module' },
    ],
  },
  { id: 'free', facts: [] },
]

/** Measured numbers, from docs/reviews/e2e-report.md (30 min soak) and tests/clientapi-parity/REPORT.md. */
const STATS = [
  { value: '~90 MB', key: 'rss' },
  { value: '3%', key: 'cpu' },
  { value: '< 20 ms', key: 'list' },
] as const

const { t, locale } = useI18n()
const router = useRouter()
const reduced = usePreferredReducedMotion()
useTitle(computed(() => `${t('welcome.pageTitle')} | Bitstream`))

const total = STEPS.length + 1 // the cover counts as the first step
const index = ref(0)
const dir = ref<1 | -1>(1)
const step = computed(() => (index.value === 0 ? null : STEPS[index.value - 1]!))
const isLast = computed(() => index.value === total - 1)
const titleOf = (i: number) => (i === 0 ? t('welcome.cover.short') : t(`welcome.steps.${STEPS[i - 1]!.id}.title`))
const announce = computed(() => `${t('welcome.stepOf', { step: index.value + 1, total })}: ${titleOf(index.value)}`)

// The scene walks along with the steps: the wide landscape pans a little each time.
const pan = computed(() => ({ transform: `translateX(-${(index.value / (total - 1)) * (20 / 120) * 100}%)` }))

const heading = ref<HTMLElement | null>(null)
function goTo(i: number) {
  if (i < 0 || i >= total || i === index.value) return
  dir.value = i > index.value ? 1 : -1
  index.value = i
}
const next = () => (isLast.value ? finish() : goTo(index.value + 1))
const back = () => goTo(index.value - 1)

function finish() {
  markWelcomeSeen()
  void router.push('/')
}

onKeyStroke('ArrowRight', (e) => {
  if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey) return
  e.preventDefault()
  if (!isLast.value) goTo(index.value + 1)
})
onKeyStroke('ArrowLeft', (e) => {
  if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey) return
  e.preventDefault()
  back()
})

const root = useTemplateRef<HTMLElement>('root')
const { direction } = useSwipe(root, {
  threshold: 60,
  onSwipeEnd: () => {
    if (direction.value === 'left' && !isLast.value) goTo(index.value + 1)
    else if (direction.value === 'right') back()
  },
})

// Each new step's heading takes focus once the out-in transition has put it in place.
const focusHeading = () => heading.value?.focus({ preventScroll: true })
onMounted(focusHeading)

const transition = computed(() => (reduced.value === 'reduce' ? 'bs-wfade' : dir.value === 1 ? 'bs-wnext' : 'bs-wprev'))
</script>

<template>
  <div ref="root" class="bs-welcome relative isolate flex min-h-dvh flex-col overflow-hidden bg-background">
    <!-- Scene: wider than the screen, it pans as the steps go by. -->
    <div class="pointer-events-none fixed inset-0 -z-10 overflow-hidden" aria-hidden="true">
      <div class="bs-welcome-pan h-full w-[120%]" :style="pan"><LandscapeArt /></div>
    </div>

    <header class="flex items-center justify-between gap-3 px-4 py-3 sm:px-8 sm:py-4">
      <div class="rounded-full bg-background/70 px-3 py-1.5 backdrop-blur-sm"><BrandLogo size="sm" /></div>
      <div class="flex items-center gap-1 rounded-full bg-background/70 p-1 backdrop-blur-sm">
        <PreferenceMenus />
        <Button v-if="!isLast" variant="ghost" size="sm" class="rounded-full" @click="finish">{{ t('welcome.skip') }}</Button>
      </div>
    </header>

    <p class="sr-only" aria-live="polite" aria-atomic="true">{{ announce }}</p>

    <main id="main" class="flex flex-1 items-center px-4 pb-24 sm:px-8 lg:px-[6vw]">
      <Transition :name="transition" mode="out-in" @after-enter="focusHeading">
        <!-- Cover -->
        <section v-if="!step" key="cover" class="max-w-[46rem] py-6" aria-labelledby="bs-welcome-h">
          <h1
            id="bs-welcome-h"
            ref="heading"
            tabindex="-1"
            class="bs-welcome-title text-[2.1rem] leading-[1.04] font-semibold tracking-[-0.035em] text-balance text-foreground outline-none sm:text-5xl lg:text-[4rem]"
          >
            {{ t('welcome.cover.title') }}
          </h1>
          <p class="mt-5 max-w-[34rem] text-lg leading-relaxed text-foreground/80 sm:text-xl">{{ t('welcome.cover.lede') }}</p>
          <Button size="lg" class="mt-8 h-11 px-5 text-base" @click="goTo(1)">
            {{ t('welcome.cover.cta') }} <ArrowRight aria-hidden="true" />
          </Button>
          <p class="mt-6 w-fit max-w-[32rem] rounded-lg bg-background/75 px-3 py-2 text-sm text-foreground/75 backdrop-blur-sm">{{ t('welcome.cover.note') }}</p>
        </section>

        <!-- One step -->
        <section
          v-else
          :key="step.id"
          class="bs-welcome-card w-full max-w-[40rem] rounded-[1.25rem] border border-border/70 bg-card/92 p-5 text-card-foreground backdrop-blur-md sm:p-8"
          aria-labelledby="bs-welcome-h"
        >
          <WelcomeIllustration :kind="step.id" class="mb-3 h-16 w-auto sm:h-20" />
          <h2 id="bs-welcome-h" ref="heading" tabindex="-1" class="text-2xl font-semibold tracking-[-0.02em] text-balance outline-none sm:text-3xl">
            {{ t(`welcome.steps.${step.id}.title`) }}
          </h2>
          <p class="mt-2 text-base leading-relaxed text-muted-foreground">{{ t(`welcome.steps.${step.id}.lede`) }}</p>

          <dl v-if="step.id === 'performance'" class="mt-5 grid grid-cols-3 gap-3 border-y border-border/70 py-4">
            <div v-for="s in STATS" :key="s.key" class="min-w-0">
              <dt class="sr-only">{{ t(`welcome.steps.performance.stats.${s.key}`) }}</dt>
              <dd class="text-xl font-semibold tracking-tight text-primary tabular-nums sm:text-2xl">{{ s.value }}</dd>
              <dd class="mt-1 text-xs leading-snug text-muted-foreground" aria-hidden="true">{{ t(`welcome.steps.performance.stats.${s.key}`) }}</dd>
            </div>
          </dl>

          <ul v-if="step.facts.length" :class="['mt-5 grid gap-x-6 gap-y-2 text-sm', step.facts.length > 5 && 'sm:grid-cols-2']">
            <li v-for="f in step.facts" :key="f" :class="['flex items-start gap-2', step.soon?.includes(f) && 'text-muted-foreground']">
              <Check v-if="!step.soon?.includes(f)" class="mt-0.5 size-4 shrink-0 text-primary" aria-hidden="true" />
              <span v-else class="mt-1.5 size-2 shrink-0 rounded-full border border-muted-foreground" aria-hidden="true" />
              <span>
                {{ t(`welcome.steps.${step.id}.facts.${f}`) }}
                <span v-if="step.soon?.includes(f)" class="ml-1 rounded-full bg-muted px-1.5 py-0.5 text-[11px] font-medium whitespace-nowrap">{{ t('welcome.soon') }}</span>
              </span>
            </li>
          </ul>

          <p v-if="step.id === 'performance'" class="mt-4 text-xs text-muted-foreground">{{ t('welcome.steps.performance.measured') }}</p>
          <p v-if="step.id === 'free'" class="mt-5 text-sm text-muted-foreground">{{ t('welcome.steps.free.after') }}</p>

          <div
            v-if="step.id === 'modules' || step.docs?.some((d) => docsLink(d.path, locale))"
            class="mt-5 flex flex-wrap items-center gap-x-4 gap-y-1.5 border-t border-border/70 pt-4 text-sm"
          >
            <span class="text-muted-foreground">{{ t('welcome.readMore') }}</span>
            <template v-for="d in step.docs" :key="d.key">
              <a
                v-if="docsLink(d.path, locale)"
                :href="docsLink(d.path, locale)"
                target="_blank"
                rel="noopener"
                class="inline-flex items-center gap-1 font-medium text-primary underline-offset-4 hover:underline"
                >{{ t(`welcome.docs.${d.key}`) }}<ExternalLink class="size-3.5" aria-hidden="true"
              /></a>
            </template>
            <RouterLink v-if="step.id === 'modules'" to="/modules" class="font-medium text-primary underline-offset-4 hover:underline" @click="markWelcomeSeen()">
              {{ t('welcome.openModules') }}
            </RouterLink>
          </div>
        </section>
      </Transition>
    </main>

    <!-- Navigation: same place on every step. -->
    <nav
      class="fixed inset-x-0 bottom-4 z-10 mx-auto flex w-[calc(100%-2rem)] max-w-[34rem] items-center justify-between gap-2 rounded-full border border-border/70 bg-card/90 p-1.5 shadow-[0_10px_30px_-12px_oklch(0.3_0.06_160/0.45)] backdrop-blur-md sm:bottom-6"
      :aria-label="t('welcome.progress')"
    >
      <Button variant="ghost" size="icon" class="size-10 rounded-full" :disabled="index === 0" :aria-label="t('welcome.back')" @click="back">
        <ArrowLeft aria-hidden="true" />
      </Button>
      <ol class="flex items-center gap-1">
        <li v-for="i in total" :key="i">
          <button
            type="button"
            class="group grid h-8 min-w-5 place-items-center rounded-full focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring"
            :aria-current="i - 1 === index ? 'step' : undefined"
            :aria-label="t('welcome.goTo', { step: i, title: titleOf(i - 1) })"
            @click="goTo(i - 1)"
          >
            <span
              :class="[
                'bs-welcome-dot block h-2 rounded-full',
                i - 1 === index ? 'w-6 bg-primary' : i - 1 < index ? 'w-2 bg-primary/55' : 'w-2 bg-muted-foreground/30 group-hover:bg-muted-foreground/60',
              ]"
            />
          </button>
        </li>
      </ol>
      <Button :class="['h-10 rounded-full', isLast ? 'px-5' : 'px-4']" @click="next">
        <template v-if="isLast">{{ t('welcome.start') }}</template>
        <template v-else>
          <span class="max-sm:sr-only">{{ t('welcome.next') }}</span> <ArrowRight aria-hidden="true" />
        </template>
      </Button>
    </nav>
    <p class="sr-only">{{ t('welcome.keysHint') }}</p>
  </div>
</template>

<style>
.bs-welcome-pan {
  transition: transform 1100ms cubic-bezier(0.22, 0.8, 0.24, 1);
}
.bs-welcome-dot {
  transition:
    width 250ms ease,
    background-color 250ms ease;
}
.bs-welcome-card {
  box-shadow: 0 24px 60px -28px oklch(0.3 0.06 160 / 0.5);
}
.bs-wnext-enter-active,
.bs-wnext-leave-active,
.bs-wprev-enter-active,
.bs-wprev-leave-active,
.bs-wfade-enter-active,
.bs-wfade-leave-active {
  transition:
    opacity 180ms ease,
    transform 220ms ease;
}
.bs-wnext-enter-from,
.bs-wprev-leave-to {
  opacity: 0;
  transform: translateX(24px);
}
.bs-wnext-leave-to,
.bs-wprev-enter-from {
  opacity: 0;
  transform: translateX(-24px);
}
.bs-wfade-enter-from,
.bs-wfade-leave-to {
  opacity: 0;
}
@media (prefers-reduced-motion: reduce) {
  .bs-welcome-pan,
  .bs-welcome-dot {
    transition: none;
  }
}
</style>
