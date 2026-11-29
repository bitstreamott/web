<script setup lang="ts">
import { ChevronRight } from '@lucide/vue'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { docsLink } from '@/config/docs'

/** Short, collapsed tips for running on managed PostgreSQL and Redis. Shown in the setup wizard and in Settings. */
const { t, locale } = useI18n()
const docs = computed(() => docsLink('/explanation/low-cost-deployment', locale.value))
const sections = [
  { key: 'postgres', tips: ['region', 'tls', 'neon', 'direct'] },
  { key: 'redis', tips: ['local', 'managed', 'lua', 'perCommand'] },
] as const
</script>

<template>
  <details class="group rounded-lg border px-3 py-2 text-sm">
    <summary
      class="flex cursor-pointer list-none items-center gap-1.5 rounded font-medium text-muted-foreground hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
    >
      <ChevronRight class="size-4 transition-transform group-open:rotate-90" aria-hidden="true" />
      {{ t('managedServices.title') }}
    </summary>
    <div class="mt-3 flex flex-col gap-3 pb-1">
      <p class="text-muted-foreground">{{ t('managedServices.intro') }}</p>
      <div v-for="s in sections" :key="s.key">
        <h3 class="font-medium">{{ t(`managedServices.${s.key}.title`) }}</h3>
        <p class="mt-0.5 text-[13px] text-muted-foreground">{{ t(`managedServices.${s.key}.examples`) }}</p>
        <ul class="mt-1.5 list-disc pl-5">
          <li v-for="tip in s.tips" :key="tip">{{ t(`managedServices.${s.key}.${tip}`) }}</li>
        </ul>
      </div>
      <a v-if="docs" :href="docs" target="_blank" rel="noopener" class="text-primary underline-offset-4 hover:underline">
        {{ t('managedServices.docs') }}
      </a>
    </div>
  </details>
</template>
