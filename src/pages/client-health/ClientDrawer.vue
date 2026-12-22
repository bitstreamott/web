<script setup lang="ts">
import { ExternalLink, HeartPulse } from '@lucide/vue'
import { useQuery } from '@tanstack/vue-query'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { RouterLink } from 'vue-router'
import { dashboardApi } from '@/api/ops'
import type { DevicePlays } from '@/api/types'
import QueryError from '@/components/common/QueryError.vue'
import { Button } from '@/components/ui/button'
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet'
import { Skeleton } from '@/components/ui/skeleton'
import { useFormat } from '@/composables/useFormat'
import AiExplain from '@/pages/content/shared/AiExplain.vue'

/** One client: likely cause, what to do, and its live sessions (GET /dashboard/client-health/{id}). */
const props = defineProps<{ id: number | null; hours: number; devices: DevicePlays[] }>()
const emit = defineEmits<{ close: [] }>()
const { t } = useI18n()
const fmt = useFormat()

const q = useQuery({
  queryKey: computed(() => ['dashboard', 'client-diagnosis', props.id, props.hours]),
  queryFn: () => dashboardApi.clientDiagnosis(props.id!, props.hours),
  enabled: computed(() => !!props.id),
  refetchInterval: 60_000,
  meta: { silent: true },
})
const d = computed(() => (props.id ? q.data.value : undefined))
const works = computed(() => props.devices.find((x) => x.device === d.value?.device && x.output === d.value?.try_output))
const ends = computed(() => Object.entries(d.value?.ends ?? {}).sort((a, b) => b[1] - a[1]))
const lasted = (s: number) => (s < 60 ? `${fmt.number(Math.round(s))} s` : fmt.duration(s))
const endText = (r: string) => (r ? t(`ops.history.endReasons.${r}`, r) : '-')
</script>

<template>
  <Sheet :open="!!id" @update:open="(v) => !v && emit('close')">
    <SheetContent class="w-full overflow-y-auto sm:max-w-xl">
      <SheetHeader>
        <SheetTitle class="pr-8">{{ d?.username ?? t('stuck.title') }}</SheetTitle>
        <SheetDescription>{{ t('stuck.detail.description') }}</SheetDescription>
      </SheetHeader>
      <div class="space-y-6 px-4 pb-6">
        <QueryError v-if="q.isError.value && !d" :error="q.error.value" @retry="q.refetch()" />
        <div v-else-if="!d" class="space-y-3"><Skeleton class="h-6 w-40" /><Skeleton class="h-24" /><Skeleton class="h-40" /></div>
        <template v-else>
          <section v-if="d.cause" class="rounded-lg border bg-muted/40 p-4">
            <h3 class="text-xs text-muted-foreground">{{ t('stability.detail.cause') }}</h3>
            <p class="mt-0.5 font-semibold">{{ t(`stuck.cause.${d.cause}.title`) }}</p>
            <p class="mt-2 text-sm">{{ t(`stuck.cause.${d.cause}.fix`) }}</p>
            <p v-if="d.cause === 'format'" class="mt-2 text-sm font-medium">
              {{ d.try_output ? t('stuck.cause.format.try', { format: d.try_output.toUpperCase() }) : t('stuck.cause.format.noTry') }}
            </p>
            <p v-if="works" class="mt-2 text-xs text-muted-foreground">
              {{ t('stuck.detail.sameApp', { format: works.output.toUpperCase(), held: fmt.number(works.held), total: fmt.number(works.clients) }) }}
            </p>
          </section>
          <p v-else class="text-sm text-muted-foreground">{{ t('stuck.detail.notListed') }}</p>

          <div class="flex flex-wrap gap-2">
            <AiExplain
              :key="`${d.line_id}-${hours}`"
              :name="d.username"
              :subject="{ subject_type: 'client', subject_id: `${hours}@${d.line_id}` }"
              :title="t('stuck.ai.client')"
              :description="t('stuck.ai.description')"
              :label="t('stability.ai.analyze')"
            />
            <Button v-if="d.cause === 'channel'" variant="outline" class="h-10 md:h-8" as-child>
              <RouterLink :to="{ path: '/channel-health', query: { channel: d.stream_id } }"><HeartPulse /> {{ t('nav.channelHealth') }}</RouterLink>
            </Button>
            <Button variant="outline" class="h-10 md:h-8" as-child>
              <RouterLink :to="`/lines/${d.line_id}`"><ExternalLink /> {{ t('stuck.detail.openLine') }}</RouterLink>
            </Button>
          </div>

          <p v-if="!d.history.length" class="text-sm text-muted-foreground">{{ t('stuck.detail.none') }}</p>
          <template v-else>
            <section>
              <h3 class="mb-2 text-sm font-medium">{{ t('stuck.detail.stats') }}</h3>
              <dl class="grid grid-cols-2 gap-3 text-sm">
                <div><dt class="text-xs text-muted-foreground">{{ t('stuck.detail.reopens') }}</dt><dd class="text-lg font-semibold tabular">{{ fmt.number(d.reopens) }}</dd></div>
                <div><dt class="text-xs text-muted-foreground">{{ t('stuck.detail.watched') }}</dt><dd class="text-lg font-semibold tabular">{{ lasted(d.watched_s) }}</dd></div>
                <div><dt class="text-xs text-muted-foreground">{{ t('stuck.detail.longest') }}</dt><dd class="text-lg font-semibold tabular">{{ lasted(d.longest_s) }}</dd></div>
                <div><dt class="text-xs text-muted-foreground">{{ t('stuck.detail.firstByte') }}</dt><dd class="text-lg font-semibold tabular">{{ fmt.number(d.first_byte_ms) }} ms</dd></div>
              </dl>
            </section>

            <section>
              <h3 class="mb-2 text-sm font-medium">{{ t('stuck.detail.formats') }}</h3>
              <ul class="divide-y rounded-lg border text-sm">
                <li v-for="f in d.formats" :key="f.device + f.output" class="px-3 py-2">
                  <p class="font-medium">{{ f.device || t('stuck.silent') }}, {{ f.output.toUpperCase() }}</p>
                  <p class="text-xs text-muted-foreground tabular">
                    {{ t('stuck.detail.formatLine', { count: fmt.number(f.sessions), held: fmt.number(f.held) }, f.sessions) }}. {{ t('stuck.detail.longest') }}: {{ lasted(f.longest_s) }}
                  </p>
                </li>
              </ul>
            </section>

            <section>
              <h3 class="mb-2 text-sm font-medium">{{ t('stuck.detail.channels') }}</h3>
              <ul class="max-h-64 divide-y overflow-y-auto rounded-lg border text-sm">
                <li v-for="c in d.by_channel" :key="c.stream_id" class="px-3 py-2">
                  <RouterLink :to="`/streams/${c.stream_id}`" class="font-medium hover:underline">{{ c.name || `#${c.stream_id}` }}</RouterLink>
                  <p class="text-xs text-muted-foreground tabular">
                    {{ t('stuck.detail.channelLine', { count: fmt.number(c.reopens), sessions: fmt.number(c.sessions) }, c.reopens)
                    }}<span v-if="c.failing" class="text-destructive">, {{ t('stuck.detail.failing') }}</span>
                  </p>
                </li>
              </ul>
            </section>

            <section>
              <h3 class="mb-2 text-sm font-medium">{{ t('stuck.detail.ends') }}</h3>
              <dl class="divide-y rounded-lg border text-sm">
                <div v-for="[k, n] in ends" :key="k" class="flex justify-between gap-3 px-3 py-2">
                  <dt>{{ endText(k) }}</dt><dd class="tabular">{{ fmt.number(n) }}</dd>
                </div>
              </dl>
            </section>

            <section>
              <h3 class="mb-2 text-sm font-medium">{{ t('stuck.detail.history') }}</h3>
              <ul class="divide-y rounded-lg border text-sm">
                <li v-for="(s, i) in d.history" :key="i" class="flex flex-wrap items-baseline justify-between gap-x-3 px-3 py-2">
                  <span class="tabular">{{ fmt.dateTime(s.started_at) }}</span>
                  <span class="text-[13px] tabular">{{ lasted(s.seconds) }}, {{ fmt.bytes(s.bytes_out) }}</span>
                  <span class="w-full text-xs text-muted-foreground">
                    {{ s.channel || `#${s.stream_id}` }}, {{ s.output.toUpperCase() }}, {{ endText(s.end_reason) }}<template v-if="s.reopen">, {{ t('stuck.detail.reopened') }}</template>
                  </span>
                </li>
              </ul>
            </section>
          </template>
        </template>
      </div>
    </SheetContent>
  </Sheet>
</template>
