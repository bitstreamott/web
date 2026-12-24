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
  /** Filled brand tile: use for the one figure that matters most on the page. */
  highlight?: boolean
  /** No border of its own: a cell inside a card that holds several figures. */
  flat?: boolean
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
      'group relative flex flex-col gap-3',
      flat ? 'p-4' : 'rounded-xl border p-5',
      highlight ? 'border-primary/15 bg-highlight text-highlight-foreground' : 'bg-card text-card-foreground',
      to && flat && 'transition-colors hover:bg-[color-mix(in_oklch,var(--muted)_50%,var(--card))]',
      to && !flat && 'transition-[border-color,box-shadow] hover:border-primary/35 hover:shadow-[0_6px_20px_-12px_color-mix(in_oklch,var(--primary)_45%,transparent)]',
    ]"
  >
    <div class="flex items-center gap-2.5">
      <span
        v-if="icon"
        :class="[
          'grid size-9 shrink-0 place-items-center rounded-full border',
          highlight ? 'border-current/25' : 'bg-card text-foreground/80',
        ]"
        aria-hidden="true"
      >
        <component :is="icon" class="size-[18px]" />
      </span>
      <span :class="['min-w-0 truncate text-[13px] font-medium', highlight ? 'opacity-85' : 'text-muted-foreground']">{{ label }}</span>
    </div>
    <!-- Value + hint row, same heights as the loaded tile. -->
    <template v-if="loading">
      <Skeleton class="h-[30px] w-24" />
      <span class="sr-only">{{ t('common.loading') }}</span>
      <Skeleton class="h-4 w-28 max-w-full" />
    </template>
    <template v-else>
      <div class="truncate text-[30px] leading-none font-extrabold tracking-[-0.03em] tabular">{{ value }}</div>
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
          <span v-if="hint" :class="highlight ? 'opacity-85' : 'text-muted-foreground'">{{ hint }}</span>
        </div>
        <Sparkline v-if="spark" :data="spark" :tone="good ? 'primary' : 'destructive'" class="shrink-0 max-sm:hidden" />
      </div>
    </template>
  </component>
</template>
