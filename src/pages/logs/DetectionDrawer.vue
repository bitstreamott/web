<script setup lang="ts">
import { useMutation, useQuery, useQueryClient } from '@tanstack/vue-query'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { RouterLink } from 'vue-router'
import { toast } from 'vue-sonner'
import { errorMessage } from '@/api/errors'
import { logsApi } from '@/api/logs'
import QueryError from '@/components/common/QueryError.vue'
import { Button } from '@/components/ui/button'
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet'
import { Skeleton } from '@/components/ui/skeleton'
import { confirm } from '@/composables/useConfirm'
import { useFormat } from '@/composables/useFormat'
import AiPanel from './AiPanel.vue'
import LogCell from './LogCell.vue'

/** Evidence of one restream or VOD theft detection, with the admin actions. */
const props = defineProps<{ kind: 'restream' | 'vod_theft'; lineId: number | null }>()
const open = defineModel<boolean>('open', { default: false })
const { t, te } = useI18n()
const fmt = useFormat()
const qc = useQueryClient()

/** One evidence line in plain words with its unit. Yes/no signs (limit 0) only show what was seen, like the player name. */
function signalText(e: { code: string; value: number; limit: number; detail?: string | null }) {
  const n = { value: fmt.number(e.value), limit: fmt.number(e.limit) }
  const key = `logs.signal.${e.code}`
  const text = te(key)
    ? t(key, n)
    : e.limit
      ? `${t('logs.detect.seen', n)} · ${t('logs.detect.limit', n)}`
      : ''
  return [text, e.detail].filter(Boolean).join(' · ')
}

const detail = useQuery({
  queryKey: computed(() => ['logs', 'detection', props.kind, props.lineId]),
  queryFn: () => logsApi.detection(props.kind, props.lineId!),
  enabled: computed(() => open.value && !!props.lineId),
  meta: { silent: true },
})
const d = computed(() => detail.data.value?.detection)

const act = useMutation({
  mutationFn: (a: 'mark' | 'clear' | 'disable' | 'allow') => logsApi.detectionAction(props.kind, props.lineId!, a),
  onSuccess: () => {
    toast.success(t('logs.detect.done'))
    void qc.invalidateQueries({ queryKey: ['logs'] })
  },
  onError: (e) => toast.error(errorMessage(e)),
})

async function run(a: 'mark' | 'clear' | 'disable' | 'allow') {
  if (a === 'disable' && !(await confirm({ title: t('logs.detect.disableTitle'), description: t('logs.detect.disableText'), confirmText: t('logs.detect.disable'), destructive: true })))
    return
  act.mutate(a)
}
</script>

<template>
  <Sheet v-model:open="open">
    <SheetContent class="w-full overflow-y-auto sm:max-w-xl">
      <SheetHeader>
        <SheetTitle>{{ t(`logs.views.${kind === 'restream' ? 'restream' : 'theft'}`) }}</SheetTitle>
        <SheetDescription>{{ t('logs.detect.description') }}</SheetDescription>
      </SheetHeader>
      <div class="space-y-5 px-4 pb-6">
        <QueryError v-if="detail.isError.value" :error="detail.error.value" @retry="detail.refetch()" />
        <div v-else-if="!d" class="space-y-3"><Skeleton class="h-6 w-40" /><Skeleton class="h-24 w-full" /><Skeleton class="h-40 w-full" /></div>
        <template v-else>
          <div class="flex flex-wrap items-center gap-3">
            <RouterLink :to="`/lines/${d.line.id}`" class="text-lg font-semibold hover:underline">{{ d.line.username }}</RouterLink>
            <LogCell format="score" :value="d.score" :row="{}" />
            <LogCell format="status" :value="d.status" :row="{}" />
          </div>
          <p class="text-sm text-muted-foreground">
            {{ t('logs.detect.owner', { name: d.owner.username }) }} · {{ t('logs.detect.peak', { n: d.peak_score }) }}
            <template v-if="d.high_since"> · {{ t('logs.detect.highSince', { when: fmt.relative(d.high_since) }) }}</template>
          </p>
          <section>
            <h3 class="mb-2 text-sm font-medium">{{ t('logs.detect.evidence') }}</h3>
            <p v-if="!d.evidence.length" class="text-sm text-muted-foreground">{{ t('logs.detect.noEvidence') }}</p>
            <ul class="divide-y rounded-lg border text-sm">
              <li v-for="e in d.evidence" :key="e.code" class="flex items-start justify-between gap-3 p-3">
                <div>
                  <p class="font-medium">{{ t(`logs.evidence.${e.code}`, e.code) }}</p>
                  <p class="text-xs text-muted-foreground">{{ signalText(e) }}</p>
                </div>
                <span class="tabular shrink-0 font-medium">+{{ e.points }}</span>
              </li>
            </ul>
          </section>
          <div class="flex flex-wrap gap-2">
            <Button size="sm" variant="outline" :disabled="act.isPending.value" @click="run('mark')">{{ t('logs.detect.mark') }}</Button>
            <Button size="sm" variant="outline" :disabled="act.isPending.value" @click="run('clear')">{{ t('logs.detect.clear') }}</Button>
            <Button v-if="kind === 'restream'" size="sm" variant="outline" :disabled="act.isPending.value" @click="run('allow')">{{ t('logs.detect.allow') }}</Button>
            <Button size="sm" variant="destructive" :disabled="act.isPending.value || !d.line_enabled" @click="run('disable')">{{ t('logs.detect.disable') }}</Button>
            <AiPanel size="sm" :view="kind === 'restream' ? 'restream' : 'theft'" :title="d.line.username" :detection="{ kind, line_id: d.line.id }" />
          </div>
          <section>
            <h3 class="mb-2 text-sm font-medium">{{ t('logs.detect.sessions') }}</h3>
            <p v-if="!detail.data.value?.recent_sessions.length" class="text-sm text-muted-foreground">{{ t('logs.empty') }}</p>
            <ul class="space-y-1 text-xs">
              <li v-for="(s, i) in detail.data.value?.recent_sessions" :key="i" class="flex flex-wrap gap-x-3 rounded bg-muted/50 px-2 py-1">
                <span class="tabular">{{ fmt.dateTime(s.started_at) }}</span>
                <span>{{ s.content_kind }} #{{ s.content_id }}</span>
                <LogCell format="ip" :value="s.ip" :row="{}" />
                <span v-if="s.asn">AS{{ s.asn }}</span>
                <span class="tabular">{{ fmt.duration((new Date(s.ended_at).getTime() - new Date(s.started_at).getTime()) / 1000) }}</span>
                <span class="tabular">{{ fmt.bytes(s.bytes_out) }}</span>
                <span class="max-w-48 truncate text-muted-foreground" :title="s.user_agent">{{ s.user_agent }}</span>
              </li>
            </ul>
          </section>
          <section>
            <h3 class="mb-2 text-sm font-medium">{{ t('logs.detect.events') }}</h3>
            <p v-if="!detail.data.value?.recent_events.length" class="text-sm text-muted-foreground">{{ t('logs.empty') }}</p>
            <ul class="space-y-1 text-xs">
              <li v-for="e in detail.data.value?.recent_events" :key="e.id" class="flex flex-wrap gap-x-3 rounded bg-muted/50 px-2 py-1">
                <span class="tabular">{{ fmt.dateTime(e.at) }}</span>
                <span class="font-mono">{{ e.type }}</span>
                <span class="font-mono">{{ e.code }}</span>
                <span v-if="e.stream_id">#{{ e.stream_id }}</span>
                <LogCell format="ip" :value="e.ip" :row="{}" />
                <span class="max-w-48 truncate text-muted-foreground" :title="e.user_agent">{{ e.user_agent }}</span>
              </li>
            </ul>
          </section>
        </template>
      </div>
    </SheetContent>
  </Sheet>
</template>
