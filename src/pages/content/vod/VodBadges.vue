<script setup lang="ts">
import { BadgeCheck, CircleHelp, CircleSlash, Clock, ExternalLink, HardDrive, Server } from '@lucide/vue'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'

/** Icons for a movie or series row: TMDB link, then how it plays (one icon per way). */
const props = defineProps<{ tmdbId?: number | null; tmdbStatus?: string; delivery: string[] }>()
const { t } = useI18n()

const tmdb = computed(() => {
  const s = props.tmdbStatus
  if (s === 'review') return { icon: CircleHelp, cls: 'text-warning', key: 'review' }
  if (props.tmdbId || s === 'matched') return { icon: BadgeCheck, cls: 'text-success', key: 'matched' }
  if (s === 'pending' || s === 'refresh') return { icon: Clock, cls: 'text-muted-foreground', key: 'pending' }
  return { icon: CircleSlash, cls: 'text-muted-foreground/70', key: 'none' }
})
const WAYS = { proxy: Server, direct: ExternalLink, local: HardDrive } as const
const ways = computed(() => (['local', 'direct', 'proxy'] as const).filter((w) => props.delivery.includes(w)))
</script>

<template>
  <span class="inline-flex items-center gap-1.5">
    <Tooltip>
      <TooltipTrigger as-child>
        <span class="inline-flex" tabindex="0" :aria-label="t(`content.vod.badges.tmdb.${tmdb.key}`)">
          <component :is="tmdb.icon" :class="['size-4', tmdb.cls]" aria-hidden="true" />
        </span>
      </TooltipTrigger>
      <TooltipContent>{{ t(`content.vod.badges.tmdb.${tmdb.key}`) }}</TooltipContent>
    </Tooltip>
    <span v-if="ways.length" class="h-4 w-px bg-border" aria-hidden="true" />
    <Tooltip v-for="w in ways" :key="w">
      <TooltipTrigger as-child>
        <span class="inline-flex" tabindex="0" :aria-label="t(`content.vod.badges.way.${w}`)">
          <component :is="WAYS[w]" class="size-4 text-muted-foreground" aria-hidden="true" />
        </span>
      </TooltipTrigger>
      <TooltipContent>{{ t(`content.vod.badges.way.${w}`) }}</TooltipContent>
    </Tooltip>
  </span>
</template>
