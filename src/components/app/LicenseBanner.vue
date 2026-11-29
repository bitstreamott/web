<script setup lang="ts">
import { ShieldAlert } from '@lucide/vue'
import { useQuery } from '@tanstack/vue-query'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { RouterLink } from 'vue-router'
import { settingsApi } from '@/api/ops'
import { useAuthStore } from '@/stores/auth'

/** Shown on every page while the platform has revoked this panel's license. Offline never shows it. */
const { t } = useI18n()
const auth = useAuthStore()
const q = useQuery({
  queryKey: ['license'],
  queryFn: settingsApi.license,
  enabled: computed(() => auth.role === 'admin' && auth.can('system:read')),
  staleTime: 5 * 60_000,
  meta: { silent: true },
})
const revoked = computed(() => q.data.value?.status === 'revoked')
</script>

<template>
  <div v-if="revoked" role="alert" class="flex items-start gap-2 border-b border-destructive/25 bg-destructive/10 px-4 py-2.5 text-sm text-destructive md:px-6">
    <ShieldAlert class="mt-0.5 size-4 shrink-0" aria-hidden="true" />
    <p>
      {{ t('license.banner') }}
      <RouterLink to="/license" class="font-medium underline underline-offset-4">{{ t('license.bannerLink') }}</RouterLink>
    </p>
  </div>
</template>
