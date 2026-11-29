<script setup lang="ts">
import { Coins } from '@lucide/vue'
import { useI18n } from 'vue-i18n'
import { RouterLink } from 'vue-router'
import { Button } from '@/components/ui/button'
import { useAuthStore } from '@/stores/auth'

/** Shown to a reseller with 0 credits: says what that blocks and opens a ready ticket asking for more. */
const { t } = useI18n()
const auth = useAuthStore()
</script>

<template>
  <div v-if="auth.role === 'reseller' && (auth.user?.credits ?? 0) <= 0" class="mb-4 flex flex-wrap items-center gap-3 rounded-xl border border-warning/40 bg-warning/10 px-4 py-3 text-sm" role="status">
    <Coins class="size-4 shrink-0 text-warning-foreground dark:text-warning" aria-hidden="true" />
    <span class="min-w-0 flex-1">{{ t('reseller.noCredits.body') }}</span>
    <Button size="sm" variant="outline" as-child class="h-10 md:h-8"><RouterLink to="/tickets?new=credits">{{ t('reseller.noCredits.ask') }}</RouterLink></Button>
  </div>
</template>