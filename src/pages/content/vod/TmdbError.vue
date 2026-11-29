<script setup lang="ts">
import { TriangleAlert } from '@lucide/vue'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { RouterLink } from 'vue-router'
import { ApiError } from '@/api/client'
import { errorMessage } from '@/api/errors'

/** TMDB errors inline: missing key links to the settings page, TMDB down says nothing was lost. */
const props = defineProps<{ error: unknown }>()
const { t } = useI18n()
const notConfigured = computed(() => props.error instanceof ApiError && props.error.code === 'tmdb_not_configured')
</script>

<template>
  <div class="flex gap-2 rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-sm" role="alert">
    <TriangleAlert class="mt-0.5 size-4 shrink-0 text-amber-600" aria-hidden="true" />
    <p>
      {{ errorMessage(error) }}
      <RouterLink v-if="notConfigured" to="/settings/tmdb" class="font-medium text-primary underline">{{ t('content.tmdb.openSettings') }}</RouterLink>
    </p>
  </div>
</template>
