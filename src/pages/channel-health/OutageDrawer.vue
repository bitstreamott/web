<script setup lang="ts">
import { useQuery } from '@tanstack/vue-query'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { dashboardApi } from '@/api/ops'
import QueryError from '@/components/common/QueryError.vue'
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet'
import { Skeleton } from '@/components/ui/skeleton'
import { useFormat } from '@/composables/useFormat'
import AiExplain from '@/pages/content/shared/AiExplain.vue'
import { useReason } from './shared'

/** One outage: the providers and the channels it took down. */
const props = defineProps<{ at: string | null; hours: number }>()
const emit = defineEmits<{ close: []; channel: [number] }>()
const { t } = useI18n()
const fmt = useFormat()
const reason = useReason()

const q = useQuery({
  queryKey: computed(() => ['dashboard', 'outage', props.at, props.hours]),
  queryFn: () => dashboardApi.outage(props.at!, props.hours),
  enabled: computed(() => !!props.at),
  meta: { silent: true },
})
const o = computed(() => (props.at ? q.data.value : undefined))
const rows = computed(() => o.value?.rows ?? [])
const hosts = computed(() => {
  const m = new Map<string, number>()
  for (const r of rows.value) m.set(r.host, (m.get(r.host) ?? 0) + 1)
  return [...m].sort((a, b) => b[1] - a[1])
})
</script>

<template>
  <Sheet :open="!!at" @update:open="(v) => !v && emit('close')">
    <SheetContent class="w-full overflow-y-auto sm:max-w-xl">
      <SheetHeader>
        <SheetTitle>{{ t('stability.outage.title') }}</SheetTitle>
        <SheetDescription>{{ o ? t('stability.outage.when', { from: fmt.dateTime(o.at), to: fmt.dateTime(o.until) }) : t('stability.outagesHelp') }}</SheetDescription>
      </SheetHeader>
      <div class="space-y-6 px-4 pb-6">
        <QueryError v-if="q.isError.value" :error="q.error.value" @retry="q.refetch()" />
        <div v-else-if="!o" class="space-y-3"><Skeleton class="h-6 w-40" /><Skeleton class="h-24" /><Skeleton class="h-40" /></div>
        <template v-else>
          <div class="flex flex-wrap items-center justify-between gap-3">
            <p>
              <span class="block text-lg font-semibold">{{ t('stability.outage.row', { count: fmt.number(o.channels) }, o.channels) }}</span>
              <span :class="['text-sm', o.still_down ? 'text-destructive' : 'text-success']">{{
                o.still_down ? t('stability.outage.stillDown', { count: fmt.number(o.still_down) }, o.still_down) : t('stability.outage.allBack')
              }}</span>
            </p>
            <AiExplain
              :key="o.at"
              :name="t('stability.outage.title')"
              :subject="{ subject_type: 'outage', subject_id: `${hours}@${o.at}` }"
              :title="t('stability.ai.outage', { time: fmt.dateTime(o.at) })"
              :description="t('stability.ai.description')"
              :label="t('stability.ai.analyze')"
            />
          </div>
          <p class="text-sm text-muted-foreground">{{ t('stability.outagesHelp') }}</p>
          <section>
            <h3 class="mb-2 text-sm font-medium">{{ t('stability.outage.hosts') }}</h3>
            <ul class="divide-y rounded-lg border text-sm">
              <li v-for="[h, n] in hosts" :key="h" class="flex justify-between gap-3 px-3 py-2">
                <span class="min-w-0 truncate">{{ h || t('stability.where.noHost') }}</span>
                <span class="shrink-0 tabular">{{ t('stability.list.count', { count: fmt.number(n) }, n) }}</span>
              </li>
            </ul>
          </section>
          <section>
            <h3 class="mb-2 text-sm font-medium">{{ t('stability.outage.channels') }}</h3>
            <ul class="divide-y rounded-lg border text-sm">
              <li v-for="r in rows" :key="r.stream_id">
                <button type="button" class="flex min-h-11 w-full items-center gap-3 px-3 py-2 text-left hover:bg-muted/50" @click="emit('channel', r.stream_id)">
                  <span class="min-w-0 flex-1">
                    <span class="block truncate font-medium">{{ r.name }}</span>
                    <span class="block truncate text-xs text-muted-foreground">{{ reason(r.reason) }}, {{ r.down_s < 60 ? t('stability.detail.brief') : fmt.duration(r.down_s) }}</span>
                  </span>
                  <span :class="['shrink-0 text-[13px]', r.off ? 'text-destructive' : 'text-success']">{{ r.off ? t('stability.outage.off') : t('stability.outage.back') }}</span>
                </button>
              </li>
            </ul>
          </section>
        </template>
      </div>
    </SheetContent>
  </Sheet>
</template>
