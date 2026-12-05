<script setup lang="ts">
// The owner's login background: their image, or the landscape art in the
// brand tone. Title and tagline sit on it when given (split layout).
// stock: the owner has not set login texts or a background yet, so the
// original welcome texts show, as before branding.
import { Building2, Church, GraduationCap, Hospital, Hotel, Network, RadioTower, Trophy } from '@lucide/vue'
import { useIntervalFn, usePreferredReducedMotion } from '@vueuse/core'
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { GREETINGS } from './greetings'
import LandscapeArt from './LandscapeArt.vue'

defineProps<{ image?: string; title?: string; tagline?: string; stock?: boolean }>()

const { t, locale } = useI18n()
const motion = usePreferredReducedMotion()

const own = computed(() => Math.max(0, GREETINGS.findIndex((g) => g.lang === locale.value)))
const step = ref(0)
const greeting = computed(() => GREETINGS[(own.value + (motion.value === 'reduce' ? 0 : step.value)) % GREETINGS.length]!)
useIntervalFn(() => motion.value !== 'reduce' && step.value++, 2500)

const uses = [
  ['hotels', Hotel],
  ['hospitals', Hospital],
  ['companies', Building2],
  ['schools', GraduationCap],
  ['churches', Church],
  ['sports', Trophy],
  ['stations', RadioTower],
  ['operators', Network],
] as const
</script>

<template>
  <aside class="relative isolate overflow-hidden">
    <img v-if="image" :src="image" alt="" class="absolute inset-0 -z-10 size-full object-cover" />
    <LandscapeArt v-else class="absolute inset-0 -z-10" />
    <div v-if="stock" class="hidden h-full flex-col justify-end p-6 md:flex lg:p-10">
      <div class="max-w-[640px] rounded-2xl bg-background/85 p-6 shadow-sm ring-1 ring-foreground/5 backdrop-blur-md lg:p-8 dark:bg-background/80">
        <p class="text-[clamp(1.75rem,3.2vw,2.75rem)] leading-[1.1] font-semibold tracking-[-0.03em] text-foreground">
          <span class="sr-only">{{ GREETINGS[own]!.text }} Bitstream</span>
          <span aria-hidden="true" class="relative block h-[1.3em] overflow-hidden leading-[1.3] text-primary">
            <Transition name="greet">
              <span :key="greeting.lang" :lang="greeting.lang" :dir="greeting.dir" class="absolute inset-x-0 top-0 truncate text-start">
                {{ greeting.text }}
              </span>
            </Transition>
          </span>
          <span aria-hidden="true" class="block">Bitstream</span>
        </p>
        <p class="mt-4 max-w-[46ch] text-[15px] leading-relaxed text-muted-foreground">{{ t('auth.panel.tagline') }}</p>
        <ul class="mt-6 hidden gap-x-5 gap-y-2.5 text-sm text-foreground md:[@media(min-height:560px)]:grid xl:grid-cols-2" :aria-label="t('auth.panel.usesLabel')">
          <li v-for="[key, Icon] in uses" :key="key" class="flex items-start gap-2.5">
            <component :is="Icon" class="mt-0.5 size-4 shrink-0 text-primary" aria-hidden="true" />
            {{ t(`auth.panel.uses.${key}`) }}
          </li>
        </ul>
      </div>
    </div>
    <div v-else-if="title || tagline" class="hidden h-full flex-col justify-end p-6 md:flex lg:p-10">
      <div class="max-w-[640px] rounded-2xl bg-background/85 p-6 shadow-sm ring-1 ring-foreground/5 backdrop-blur-md lg:p-8 dark:bg-background/80">
        <p v-if="title" class="text-[clamp(1.75rem,3.2vw,2.75rem)] leading-[1.1] font-semibold tracking-[-0.03em] text-foreground">
          {{ title }}
        </p>
        <p v-if="tagline" class="mt-4 max-w-[46ch] text-[15px] leading-relaxed whitespace-pre-line text-muted-foreground">{{ tagline }}</p>
      </div>
    </div>
  </aside>
</template>

<style scoped>
/* Keyframes, not transitions: they start on the class alone, so a slow frame never leaves the line blank. */
.greet-enter-active {
  animation: greet-in 0.6s cubic-bezier(0.22, 1, 0.36, 1);
}
.greet-leave-active {
  animation: greet-out 0.6s cubic-bezier(0.22, 1, 0.36, 1) forwards;
}
@keyframes greet-in {
  from {
    transform: translateY(-70%);
    opacity: 0;
  }
}
@keyframes greet-out {
  to {
    transform: translateY(70%);
    opacity: 0;
  }
}
</style>
