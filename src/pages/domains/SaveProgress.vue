<script setup lang="ts">
import { Circle, CircleCheck, CircleX, LoaderCircle } from '@lucide/vue'
import { useI18n } from 'vue-i18n'
import { SAVE_STEPS, type SaveStep } from './useAddressSave'

/** The steps of a save inside its window, and the reason when one stops. */
defineProps<{ step: SaveStep | null; failed: string; busy: boolean }>()
const { t } = useI18n()
</script>

<template>
  <div v-if="step" class="space-y-2">
    <ol class="divide-y rounded-lg border" aria-live="polite">
      <li v-for="(s, i) in SAVE_STEPS" :key="s" class="flex items-center gap-3 px-3 py-2 text-sm">
        <CircleCheck v-if="i < SAVE_STEPS.indexOf(step) || (s === step && !busy && !failed)" class="size-4 shrink-0 text-success" aria-hidden="true" />
        <CircleX v-else-if="s === step && failed" class="size-4 shrink-0 text-destructive" aria-hidden="true" />
        <LoaderCircle v-else-if="s === step" class="size-4 shrink-0 animate-spin" aria-hidden="true" />
        <Circle v-else class="size-4 shrink-0 text-muted-foreground/50" aria-hidden="true" />
        <span :class="s === step ? 'font-medium' : i > SAVE_STEPS.indexOf(step) && 'text-muted-foreground'">{{ t(`domainsPlan.steps.${s}`) }}</span>
      </li>
    </ol>
    <div v-if="failed" role="alert" class="rounded-lg bg-destructive/10 px-3 py-2.5 text-sm">
      <p class="text-destructive">{{ failed }}</p>
      <p v-if="step !== 'save'" class="mt-1 text-[13px] text-muted-foreground">{{ t('domainsPlan.steps.savedNoDns') }}</p>
    </div>
  </div>
</template>
