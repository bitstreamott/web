<script setup lang="ts">
import { ArrowLeft, KeyRound } from '@lucide/vue'
import { useI18n } from 'vue-i18n'
import { RouterLink } from 'vue-router'
import { Button } from '@/components/ui/button'

// ponytail: placeholder until the API has a reset flow (POST /auth/forgot + emailed link).
const { t } = useI18n()
</script>

<template>
  <div class="w-full max-w-[380px]">
    <div class="grid size-11 place-items-center rounded-full bg-accent text-accent-foreground">
      <KeyRound class="size-5" aria-hidden="true" />
    </div>
    <h1 class="mt-4 text-2xl font-semibold tracking-[-0.02em]">{{ t('auth.forgot.title') }}</h1>
    <p class="mt-2 text-sm text-muted-foreground">{{ t('auth.forgot.body') }}</p>
    <ul class="mt-4 list-disc space-y-1.5 pl-5 text-sm text-muted-foreground">
      <li>{{ t('auth.forgot.reseller') }}</li>
      <li>{{ t('auth.forgot.admin') }}</li>
    </ul>
    <Button as-child variant="outline" size="lg" class="mt-6 h-11 w-full md:h-10">
      <RouterLink to="/login"><ArrowLeft aria-hidden="true" /> {{ t('auth.forgot.back') }}</RouterLink>
    </Button>
  </div>
</template>
