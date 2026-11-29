<script setup lang="ts">
import { MapPinOff } from '@lucide/vue'
import { useI18n } from 'vue-i18n'
import { RouterLink } from 'vue-router'
import EmptyState from '@/components/common/EmptyState.vue'
import { Button } from '@/components/ui/button'

const { t } = useI18n()
</script>

<template>
  <EmptyState :icon="MapPinOff" :title="t('notFound.title')" :description="t('notFound.body')" class="mt-10">
    <Button as-child><RouterLink to="/">{{ t('notFound.home') }}</RouterLink></Button>
  </EmptyState>
</template>
