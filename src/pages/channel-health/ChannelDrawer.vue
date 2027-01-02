<script setup lang="ts">
import { ExternalLink, FlaskConical, LoaderCircle, RotateCw } from '@lucide/vue'
import { useMutation, useQuery } from '@tanstack/vue-query'
import { computed, reactive, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { RouterLink } from 'vue-router'
import { toast } from 'vue-sonner'
import { streamsApi } from '@/api/content'
import { errorMessage } from '@/api/errors'
import { dashboardApi } from '@/api/ops'
import QueryError from '@/components/common/QueryError.vue'
import StatusBadge from '@/components/common/StatusBadge.vue'
import { Button } from '@/components/ui/button'
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet'
import { Skeleton } from '@/components/ui/skeleton'
import { confirm } from '@/composables/useConfirm'
import { useFormat } from '@/composables/useFormat'
import AiExplain from '@/pages/content/shared/AiExplain.vue'
import { stateStatus } from '@/pages/content/shared/lib'
import { useReason } from './shared'

/** One channel: likely cause, what to do, its sources and its falls (GET /dashboard/stability/{id}). */
const props = defineProps<{ id: number | null; hours: number }>()
const emit = defineEmits<{ close: [] }>()
const { t, te } = useI18n()
const fmt = useFormat()
const reason = useReason()

const q = useQuery({
  queryKey: computed(() => ['dashboard', 'diagnosis', props.id, props.hours]),
  queryFn: () => dashboardApi.diagnosis(props.id!, props.hours),
  enabled: computed(() => !!props.id),
  refetchInterval: 60_000,
  meta: { silent: true },
})
const d = computed(() => (props.id ? q.data.value : undefined))
const lasted = (start: string, end: string) => {
  const s = (new Date(end).getTime() - new Date(start).getTime()) / 1000
  return s < 60 ? t('stability.detail.brief') : t('stability.detail.lasted', { time: fmt.duration(s) })
}

// Source tests, one at a time per source. Cleared when another channel opens.
const tests = reactive(new Map<number, { loading?: boolean; ok?: boolean; text?: string }>())
watch(
  () => props.id,
  () => tests.clear(),
)
async function test(source: number) {
  const id = props.id
  if (!id) return
  tests.set(source, { loading: true })
  let r: { ok: boolean; text: string }
  try {
    const p = await streamsApi.probe(id, source)
    const code = `content.probe.errors.${p.error_code}`
    r = p.ok
      ? { ok: true, text: [t('stability.detail.testOk'), p.video?.[0]?.height ? `${p.video[0].height}p` : ''].filter(Boolean).join(', ') }
      : { ok: false, text: t(p.error_code && te(code) ? code : 'content.probe.errors.probe_failed') }
  } catch (e) {
    r = { ok: false, text: errorMessage(e) }
  }
  if (props.id === id) tests.set(source, r)
}

const restart = useMutation({
  mutationFn: (id: number) => streamsApi.restart(id),
  onSuccess: (r) => {
    const failed = r.nodes?.find((n) => n.accepted === false)
    if (!r.nodes?.length) toast.error(t('stability.detail.noServers'))
    else if (failed) toast.error(failed.code && te(`content.live.nodeErr.${failed.code}`) ? t(`content.live.nodeErr.${failed.code}`) : (failed.error ?? t('content.reasons.unavailable')))
    else toast.success(t('stability.detail.restarted'))
    void q.refetch()
  },
  onError: (e) => toast.error(errorMessage(e)),
})
async function askRestart() {
  const c = d.value
  if (!c) return
  // Only a channel on air has viewers to lose.
  if (['running', 'fallback', 'offline_video'].includes(c.state)) {
    const ok = await confirm({ title: t('stability.detail.restartAsk', { name: c.name }), description: t('stability.detail.restartText'), confirmText: t('stability.detail.restart') })
    if (!ok) return
  }
  restart.mutate(c.stream_id)
}
</script>

<template>
  <Sheet :open="!!id" @update:open="(v) => !v && emit('close')">
    <SheetContent class="w-full overflow-y-auto sm:max-w-xl">
      <SheetHeader>
        <SheetTitle class="pr-8">{{ d?.name ?? t('stability.title') }}</SheetTitle>
        <SheetDescription>{{ t('stability.detail.description') }}</SheetDescription>
      </SheetHeader>
      <div class="space-y-6 px-4 pb-6">
        <QueryError v-if="q.isError.value && !d" :error="q.error.value" @retry="q.refetch()" />
        <div v-else-if="!d" class="space-y-3"><Skeleton class="h-6 w-40" /><Skeleton class="h-24" /><Skeleton class="h-40" /></div>
        <template v-else>
          <div class="flex flex-wrap items-center gap-2">
            <StatusBadge :status="stateStatus(d.state as never)" />
            <span v-if="d.group" class="text-sm text-muted-foreground">{{ t(`stability.${d.group}`) }}</span>
          </div>

          <section v-if="d.cause" class="rounded-lg border bg-muted/40 p-4">
            <h3 class="text-xs text-muted-foreground">{{ t('stability.detail.cause') }}</h3>
            <p class="mt-0.5 font-semibold">{{ t(`stability.cause.${d.cause}.title`) }}</p>
            <p class="mt-2 text-sm">{{ t(`stability.cause.${d.cause}.fix`) }}</p>
            <p v-if="d.sources < 2" class="mt-2 text-sm">{{ t('stability.addBackup') }}</p>
            <p v-if="d.provider.dead + d.provider.unstable > 1" class="mt-2 text-xs text-muted-foreground">
              {{ d.host }}. {{ t('stability.detail.provider', { bad: fmt.number(d.provider.dead + d.provider.unstable), total: fmt.number(d.provider.channels) }) }}
            </p>
          </section>

          <div class="flex flex-wrap gap-2">
            <AiExplain :key="d.stream_id" :stream-id="d.stream_id" :name="d.name" :label="t('stability.ai.analyze')" />
            <Button variant="outline" class="h-10 md:h-8" :disabled="restart.isPending.value" @click="askRestart"><RotateCw /> {{ t('stability.detail.restart') }}</Button>
            <Button variant="outline" class="h-10 md:h-8" as-child>
              <RouterLink :to="`/streams/${d.stream_id}`"><ExternalLink /> {{ t('stability.detail.openChannel') }}</RouterLink>
            </Button>
          </div>

          <section>
            <h3 class="mb-2 text-sm font-medium">{{ t('stability.detail.stats') }}</h3>
            <dl class="grid grid-cols-2 gap-3 text-sm">
              <div><dt class="text-xs text-muted-foreground">{{ t('stability.detail.falls') }}</dt><dd class="text-lg font-semibold tabular">{{ fmt.number(d.falls_total) }}</dd></div>
              <div><dt class="text-xs text-muted-foreground">{{ t('stability.detail.offAir') }}</dt><dd class="text-lg font-semibold tabular">{{ fmt.duration(d.down_s) }}</dd></div>
              <div><dt class="text-xs text-muted-foreground">{{ t('stability.detail.played') }}</dt><dd class="text-lg font-semibold tabular">{{ fmt.number(d.played) }}</dd></div>
              <div><dt class="text-xs text-muted-foreground">{{ t('stability.detail.failed') }}</dt><dd :class="['text-lg font-semibold tabular', d.failed && 'text-destructive']">{{ fmt.number(d.failed) }}</dd></div>
            </dl>
          </section>

          <section>
            <h3 class="mb-2 text-sm font-medium">{{ t('stability.detail.sources') }}</h3>
            <p v-if="!d.source_states.length" class="text-sm text-muted-foreground">{{ t('stability.where.noHost') }}</p>
            <ul v-else class="divide-y rounded-lg border text-sm">
              <li v-for="s in d.source_states" :key="s.id" class="flex items-start justify-between gap-3 p-3">
                <div class="min-w-0">
                  <p class="truncate font-medium">{{ s.position === 1 ? t('stability.detail.main') : t('stability.detail.backup', { n: s.position - 1 }) }}, {{ s.host }}</p>
                  <p class="text-xs text-muted-foreground">
                    <template v-if="s.errors">
                      {{ t('stability.detail.errors', { count: fmt.number(s.errors) }, s.errors)
                      }}<template v-if="s.last_error_at">, {{ t('stability.detail.lastError', { time: fmt.relative(s.last_error_at), reason: reason(s.code) }) }}</template>
                    </template>
                    <template v-else>{{ t('stability.detail.noErrors') }}</template>
                  </p>
                  <p v-if="s.message" class="mt-1 font-mono text-[11px] break-words text-muted-foreground">{{ s.message }}</p>
                  <p v-if="tests.get(s.id)?.text" role="status" :class="['mt-1 text-xs font-medium', tests.get(s.id)?.ok ? 'text-success' : 'text-destructive']">{{ tests.get(s.id)?.text }}</p>
                </div>
                <Button size="sm" variant="outline" class="shrink-0" :disabled="tests.get(s.id)?.loading" @click="test(s.id)">
                  <LoaderCircle v-if="tests.get(s.id)?.loading" class="animate-spin motion-reduce:animate-none" /><FlaskConical v-else />
                  {{ tests.get(s.id)?.loading ? t('stability.detail.testing') : t('stability.detail.test') }}
                </Button>
              </li>
            </ul>
          </section>

          <section>
            <h3 class="mb-2 text-sm font-medium">{{ t('stability.detail.history') }}</h3>
            <p v-if="!d.history.length" class="text-sm text-muted-foreground">{{ t('stability.detail.noFalls') }}</p>
            <ul v-else class="divide-y rounded-lg border text-sm">
              <li v-for="f in d.history" :key="f.start" class="flex flex-wrap items-baseline justify-between gap-x-3 px-3 py-2">
                <span class="tabular">{{ fmt.dateTime(f.start) }}</span>
                <span :class="['text-[13px] tabular', f.ongoing ? 'text-destructive' : 'text-muted-foreground']">{{ f.ongoing ? t('stability.detail.ongoing') : lasted(f.start, f.end) }}</span>
                <span class="w-full text-xs text-muted-foreground">{{ reason(f.reason) }}<template v-if="f.together">, {{ t('stability.detail.together') }}</template></span>
              </li>
            </ul>
            <p class="mt-2 text-xs text-muted-foreground">{{ t('stability.detail.approx') }}</p>
          </section>
        </template>
      </div>
    </SheetContent>
  </Sheet>
</template>
