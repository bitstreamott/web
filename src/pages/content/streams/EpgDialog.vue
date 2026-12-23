<script setup lang="ts">
import { useQuery } from '@tanstack/vue-query'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { RouterLink } from 'vue-router'
import { epgApi } from '@/api/content'
import type { Stream } from '@/api/types'
import QueryError from '@/components/common/QueryError.vue'
import ResponsiveDialog from '@/components/common/ResponsiveDialog.vue'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'

/** What a channel shows from now on, by day, in the time zone of the panel. */
const props = defineProps<{ stream: Stream | null }>()
const open = defineModel<boolean>('open', { default: false })
const { t, locale } = useI18n()

const channel = computed(() => props.stream?.epg_channel_id ?? 0)
const guide = useQuery({
  queryKey: computed(() => ['epg', 'programmes', channel.value]),
  queryFn: () => epgApi.programmes(channel.value),
  enabled: computed(() => open.value && channel.value > 0),
  refetchInterval: 60_000, // moves "now" along
})
const zone = computed(() => guide.data.value?.timezone ?? 'UTC')

const days = computed(() => {
  const day = (o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat(locale.value, { ...o, timeZone: zone.value })
  const key = day({ year: 'numeric', month: '2-digit', day: '2-digit' })
  const title = day({ weekday: 'long', day: 'numeric', month: 'long' })
  const clock = day({ hour: '2-digit', minute: '2-digit' })
  const now = Date.now()
  const today = key.format(now)
  const out: { key: string; title: string; items: { start: string; time: string; title: string; description: string; now: boolean }[] }[] = []
  for (const p of guide.data.value?.data ?? []) {
    const start = new Date(p.start)
    const end = new Date(p.end)
    const k = key.format(start)
    if (out.at(-1)?.key !== k) out.push({ key: k, title: k === today ? t('player.epg.today', { day: title.format(start) }) : title.format(start), items: [] })
    out.at(-1)!.items.push({
      start: p.start,
      time: t('player.epg.time', { start: clock.format(start), end: clock.format(end) }),
      title: p.title,
      description: p.description ?? '',
      now: start.getTime() <= now && now < end.getTime(),
    })
  }
  return out
})
</script>

<template>
  <ResponsiveDialog v-model:open="open" :title="t('player.epg.title', { name: stream?.name ?? '' })" :description="channel && guide.data.value ? t('player.epg.zone', { tz: zone.replaceAll('_', ' ') }) : undefined" class="sm:max-w-2xl">
    <div v-if="!channel" class="flex flex-col items-start gap-3 py-4 text-sm text-muted-foreground">
      {{ t('player.epg.none') }}
      <Button variant="outline" size="sm" as-child><RouterLink to="/epg">{{ t('player.epg.choose') }}</RouterLink></Button>
    </div>
    <QueryError v-else-if="guide.isError.value && !guide.data.value" :error="guide.error.value" @retry="guide.refetch()" />
    <div v-else-if="guide.isPending.value" class="flex flex-col gap-2 py-1" aria-busy="true"><Skeleton v-for="i in 6" :key="i" class="h-10 w-full" /></div>
    <p v-else-if="!days.length" class="py-6 text-center text-sm text-muted-foreground">{{ t('player.epg.empty') }}</p>
    <section v-for="d in days" v-else :key="d.key" class="pb-4">
      <h3 class="sticky -top-1 z-10 bg-popover py-2 text-sm font-semibold first-letter:uppercase">{{ d.title }}</h3>
      <ul class="divide-y">
        <li v-for="p in d.items" :key="p.start" :class="['flex gap-4 py-2 text-sm', p.now && 'rounded-md bg-success/10']">
          <time :datetime="p.start" class="shrink-0 pl-2 font-mono whitespace-nowrap text-xs leading-5 text-muted-foreground tabular-nums">{{ p.time }}</time>
          <div class="min-w-0 flex-1 pr-2">
            <span class="font-medium">{{ p.title }}</span>
            <span v-if="p.now" class="ml-2 rounded bg-success/15 px-1.5 py-0.5 text-xs font-medium text-success">{{ t('player.epg.now') }}</span>
            <p v-if="p.description" class="line-clamp-2 text-xs text-muted-foreground" :title="p.description">{{ p.description }}</p>
          </div>
        </li>
      </ul>
    </section>
  </ResponsiveDialog>
</template>
