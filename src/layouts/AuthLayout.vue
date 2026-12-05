<script setup lang="ts">
// The login screens belong to the panel owner: their logo, texts, layout and
// background. Nothing here names Bitstream (the panel itself carries the
// "Made with Bitstream" footer once signed in).
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import PreferenceMenus from '@/components/app/PreferenceMenus.vue'
import AuthPanel from '@/components/auth/AuthPanel.vue'
import ServiceLogo from '@/components/brand/ServiceLogo.vue'
import { useBranding } from '@/composables/useBranding'

const { t } = useI18n()
const { brand, name, background } = useBranding()
const layout = computed(() => brand.value?.login_layout ?? 'split')
const title = computed(() => brand.value?.login_title || name.value)
const tagline = computed(() => brand.value?.login_tagline ?? '')
const notice = computed(() => brand.value?.login_notice ?? '')
const footer = computed(() => brand.value?.login_footer ?? '')
// Until the owner sets login texts or a background, the original welcome texts show.
const stock = computed(() => !brand.value?.login_title && !tagline.value && !background.value)
</script>

<template>
  <!-- Split: background and texts on one side, form on the other. -->
  <div v-if="layout === 'split'" class="grid min-h-dvh bg-background md:grid-cols-[2fr_3fr] lg:grid-cols-2">
    <!-- Phones: a short band of the background. Tablet and up: the full panel, pinned while the form scrolls. -->
    <AuthPanel class="h-24 md:sticky md:top-0 md:h-dvh" :image="background" :title="title" :tagline="tagline" :stock="stock" />
    <div class="flex min-w-0 flex-col">
      <header class="flex items-center justify-between gap-3 px-4 py-4 sm:px-8">
        <ServiceLogo />
        <div class="flex items-center"><PreferenceMenus /></div>
      </header>
      <main id="main" class="flex flex-1 flex-col items-center justify-start px-4 pt-6 pb-12 sm:justify-center sm:px-8 sm:pt-0">
        <RouterView />
        <p v-if="notice" class="mt-6 w-full max-w-sm text-center text-sm whitespace-pre-line text-muted-foreground">{{ notice }}</p>
      </main>
      <footer v-if="footer || stock" class="px-4 pb-6 text-center text-xs text-muted-foreground">{{ footer || t('auth.footer') }}</footer>
    </div>
  </div>

  <!-- Center and full: one card in the middle, on a plain tinted page or over the background. -->
  <div v-else class="relative isolate flex min-h-dvh flex-col" :class="layout === 'center' ? 'bs-auth-tint' : ''">
    <AuthPanel v-if="layout === 'full'" class="fixed! inset-0 -z-10" :image="background" />
    <header class="flex justify-end px-4 py-4 sm:px-8">
      <div class="flex items-center rounded-full" :class="layout === 'full' ? 'bg-background/80 backdrop-blur-md' : ''"><PreferenceMenus /></div>
    </header>
    <main id="main" class="flex flex-1 items-start justify-center px-4 pb-12 sm:items-center sm:px-8">
      <div
        class="w-full max-w-md rounded-2xl p-6 sm:p-8"
        :class="layout === 'full' ? 'bg-background/90 shadow-lg ring-1 ring-foreground/5 backdrop-blur-md' : 'bg-card shadow-sm ring-1 ring-foreground/5'"
      >
        <div class="mb-6 flex flex-col items-center gap-3 text-center">
          <ServiceLogo size="lg" />
          <p v-if="brand?.login_title" class="text-lg font-semibold tracking-[-0.02em]">{{ brand.login_title }}</p>
          <p v-if="tagline" class="text-sm whitespace-pre-line text-muted-foreground">{{ tagline }}</p>
        </div>
        <RouterView />
        <p v-if="notice" class="mt-6 text-center text-sm whitespace-pre-line text-muted-foreground">{{ notice }}</p>
      </div>
    </main>
    <footer v-if="footer" class="px-4 pb-6 text-center text-xs" :class="layout === 'full' ? 'text-foreground drop-shadow' : 'text-muted-foreground'">
      <span :class="layout === 'full' ? 'rounded-full bg-background/80 px-3 py-1 backdrop-blur-md' : ''">{{ footer }}</span>
    </footer>
  </div>
</template>

<style scoped>
.bs-auth-tint {
  background:
    radial-gradient(60rem 30rem at 50% -10%, color-mix(in oklch, var(--primary) 16%, transparent), transparent),
    var(--background);
}
</style>
