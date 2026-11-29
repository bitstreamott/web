<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import { Switch } from '@/components/ui/switch'

/** "Adult content" switch for a category (category page and inline create). */
const model = defineModel<boolean>({ required: true })
defineProps<{ compact?: boolean }>()
const { t } = useI18n()
</script>

<template>
  <label class="flex min-h-10 cursor-pointer items-start gap-2 text-sm md:min-h-8">
    <Switch v-model="model" class="mt-0.5" />
    <span class="flex flex-col">
      <span class="font-medium">{{ t('content.categories.adult') }}</span>
      <span v-if="!compact" class="text-[13px] text-muted-foreground">{{ t('content.categories.adultHint') }}</span>
    </span>
  </label>
</template>
