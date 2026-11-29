<script setup lang="ts">
import { ArrowDownRight, ArrowUpRight } from '@lucide/vue'
import { computed, type Component } from 'vue'
import { useI18n } from 'vue-i18n'
import { RouterLink, type RouteLocationRaw } from 'vue-router'
import { useFormat } from '@/composables/useFormat'
import Sparkline from './Sparkline.vue'
import { Skeleton } from '@/components/ui/skeleton'

/** KPI tile: value, trend vs a comparison period, optional sparkline and link to the detail page. */
const props = defineProps<{
  label: string
  value: string
  /** Comparison text, e.g. "vs yesterday". */
  hint?: string
  icon?: Component
  /** Change as a ratio (0.12 = +12%). */
  delta?: number
  /** When a rise is bad (offline streams, errors), flip the colors. */
  invertDelta?: boolean
  spark?: number[]
  to?: RouteLocationRaw
  loading?: boolean
}>()

const { t } = useI18n()
const fmt = useFormat()
const good = computed(() => (props.delta ?? 0) >= 0 !== Boolean(props.invertDelta))
</script>

<template>
  <component
    :is="to ? RouterLink : 'div'"
    :to="to"
    :class="[
      'group relative flex flex-col gap-3 rounded-xl border bg-card p-4 text-card-foreground',
      to && 'transition-colors hover:border-primary/30 hover:bg-accent/25',
    ]"
  >
    <div class="flex items-center justify-between gap-2">
      <span class="text-[13px] font-medium text-muted-foreground">{{ label }}</span>
      <component :is="icon" v-if="icon" class="size-4 text-muted-foreground" aria-hidden="true" />
    </div>
    <!-- Value + hint row, same heights as the loaded tile. -->
    <template v-if="loading">
      <Skeleton class="h-[26px] w-24" />
      <span class="sr-only">{{ t('common.loading') }}</span>
      <Skeleton class="h-4 w-28 max-w-full" />
    </template>
    <template v-else>
      <div class="truncate text-[26px] leading-none font-semibold tracking-[-0.03em] tabular">{{ value }}</div>
      <div class="flex items-end justify-between gap-3">
        <div class="flex min-w-0 flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs">
          <span
            v-if="delta !== undefined"
            :class="['inline-flex items-center gap-0.5 font-medium tabular', good ? 'text-success' : 'text-destructive']"
          >
            <ArrowUpRight v-if="delta >= 0" class="size-3.5" aria-hidden="true" />
            <ArrowDownRight v-else class="size-3.5" aria-hidden="true" />
            <span class="sr-only">{{ delta >= 0 ? t('stat.up') : t('stat.down') }}</span>
            {{ fmt.percent(Math.abs(delta)) }}
          </span>
          <span v-if="hint" class="text-muted-foreground">{{ hint }}</span>
        </div>
        <Sparkline v-if="spark" :data="spark" :tone="good ? 'primary' : 'destructive'" class="shrink-0" />
      </div>
    </template>
  </component>
</template>
