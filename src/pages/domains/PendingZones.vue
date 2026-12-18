<script setup lang="ts">
import { Info } from '@lucide/vue'
import { useI18n } from 'vue-i18n'

/** Domains just added to Cloudflare: they work once the registrar points at these name servers. */
defineProps<{ zones: { name: string; name_servers: string[] }[] }>()
const { t } = useI18n()
</script>

<template>
  <div v-if="zones.length" class="flex flex-col gap-2 rounded-lg border border-warning/30 bg-warning/8 p-3 text-sm" role="status">
    <p class="flex items-center gap-2 font-medium"><Info class="size-4" aria-hidden="true" /> {{ t('domainsPlan.pending.title') }}</p>
    <p class="text-muted-foreground">{{ t('domainsPlan.pending.body') }}</p>
    <ul class="flex flex-col gap-1.5">
      <li v-for="z in zones" :key="z.name">
        <span class="font-medium">{{ z.name }}</span>:
        <code v-for="ns in z.name_servers" :key="ns" class="ml-1.5 rounded bg-muted px-1.5 py-0.5 font-mono text-xs">{{ ns }}</code>
      </li>
    </ul>
  </div>
</template>
