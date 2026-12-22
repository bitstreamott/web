<script setup lang="ts">
import { ChevronDown } from '@lucide/vue'
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { RouterLink } from 'vue-router'
import type { ClientSession } from '@/api/types'
import { Button } from '@/components/ui/button'
import { useFormat } from '@/composables/useFormat'
import { useReason } from '@/pages/channel-health/shared'

/** The drops of one client, one by one. Each opens to what was recorded at that moment. */
const props = defineProps<{ sessions: ClientSession[]; whys: Record<string, number> }>()
const { t } = useI18n()
const fmt = useFormat()
const reason = useReason()

const falls = computed(() => Object.values(props.whys).reduce((a, n) => a + n, 0))
/** A why code, 'falls' for every drop, or 'all' for the sessions that did not drop too. */
const filter = ref(falls.value ? 'falls' : 'all')
const filters = computed(() => [
  { key: 'falls', label: t('stuck.fall.all'), n: falls.value },
  ...Object.entries(props.whys)
    .sort((a, b) => b[1] - a[1])
    .map(([key, n]) => ({ key, label: t(`stuck.cause.${key}.title`), n })),
  { key: 'all', label: t('stuck.fall.sessions'), n: undefined },
])
const PAGE = 30
const shown = ref(PAGE)
const rows = computed(() => props.sessions.filter((s) => filter.value === 'all' || (filter.value === 'falls' ? s.back_s !== null : s.why === filter.value)))
const pick = (k: string) => {
  filter.value = k
  shown.value = PAGE
}

/** With seconds: a TV can drop three times in one minute. */
const at = (d: string) => fmt.date(d, { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' })
const secs = (s: number) => (s < 10 ? `${fmt.number(Math.round(s * 10) / 10)} s` : s < 60 ? `${Math.round(s)} s` : fmt.duration(s))
const ms = (n: number) => secs(n / 1000)
const line = (s: ClientSession) => {
  const time = secs(s.seconds)
  if (s.back_s === null) return t('stuck.fall.noReturn', { time })
  return t(s.back_s < 0 ? 'stuck.fall.lineOverlap' : 'stuck.fall.line', { time, back: secs(Math.abs(s.back_s)) })
}
function facts(s: ClientSession): { k: string; v: string }[] {
  const rate = s.seconds > 0 ? Math.round((s.bytes_out * 8) / s.seconds / 1e5) / 10 : 0
  const out = [
    { k: 'started', v: at(s.started_at) },
    { k: 'ended', v: at(s.ended_at) },
    { k: 'played', v: secs(s.seconds) },
  ]
  if (s.back_s !== null) out.push({ k: 'back', v: s.back_s < 0 ? t('stuck.fall.early', { back: secs(-s.back_s) }) : secs(s.back_s) })
  out.push(
    { k: 'app', v: `${s.device || t('stuck.silent')}, ${s.output.toUpperCase()}` },
    { k: 'isp', v: s.isp || t('stuck.noIsp') },
    { k: 'end', v: s.end_reason ? t(`ops.history.endReasons.${s.end_reason}`, s.end_reason) : '-' },
    { k: 'data', v: t('stuck.fall.rate', { size: fmt.bytes(s.bytes_out), rate: fmt.number(rate) }) },
    { k: 'first', v: s.first_byte_ms === null ? '-' : ms(s.first_byte_ms) },
  )
  if (s.back_s !== null) out.push({ k: 'error', v: s.error_code ? reason(s.error_code) : t('stuck.fall.noError') }, { k: 'others', v: fmt.number(s.others) })
  if (s.play)
    out.push(
      { k: 'start', v: s.play.start_ms ? ms(s.play.start_ms) : t('stuck.fall.unknown') },
      { k: 'wait', v: ms(s.play.wait_ms) },
      { k: 'stall', v: ms(s.play.stall_ms) },
      { k: 'skips', v: fmt.number(s.play.skips) },
    )
  return out
}
</script>

<template>
  <section>
    <h3 class="text-sm font-medium">{{ t('stuck.fall.title') }}</h3>
    <p class="text-xs text-muted-foreground">{{ t('stuck.fall.help') }}</p>
    <div class="mt-2 flex flex-wrap gap-1.5" role="group" :aria-label="t('stuck.fall.title')">
      <button
        v-for="f in filters"
        :key="f.key"
        type="button"
        :aria-pressed="filter === f.key"
        :class="['min-h-9 rounded-md border px-2.5 py-1 text-left text-[13px] transition-colors md:min-h-7', filter === f.key ? 'border-primary bg-primary text-primary-foreground' : 'hover:bg-muted/50']"
        @click="pick(f.key)"
      >
        {{ f.label }}<span v-if="f.n !== undefined" class="ml-1.5 font-semibold tabular">{{ fmt.number(f.n) }}</span>
      </button>
    </div>
    <ul class="mt-3 divide-y rounded-lg border text-sm">
      <li v-for="s in rows.slice(0, shown)" :key="s.started_at + s.stream_id">
        <details class="group">
          <summary class="flex cursor-pointer list-none items-start gap-3 px-3 py-2.5 hover:bg-muted/50 [&::-webkit-details-marker]:hidden">
            <span class="min-w-0 flex-1">
              <span class="flex flex-wrap items-baseline justify-between gap-x-3">
                <span class="font-medium tabular">{{ at(s.ended_at) }}</span>
                <span class="text-[13px] tabular">{{ line(s) }}</span>
              </span>
              <span v-if="s.why" class="mt-0.5 block">{{ t(`stuck.cause.${s.why}.title`) }}</span>
              <span class="mt-0.5 block text-xs text-muted-foreground">{{ s.channel || `#${s.stream_id}` }}, {{ s.device || t('stuck.silent') }}, {{ s.output.toUpperCase() }}</span>
            </span>
            <ChevronDown class="mt-0.5 size-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-180 motion-reduce:transition-none" aria-hidden="true" />
          </summary>
          <div class="space-y-3 border-t bg-muted/30 px-3 py-3">
            <p v-if="s.why">{{ t(`stuck.cause.${s.why}.fix`) }}</p>
            <dl class="grid gap-x-4 gap-y-2 sm:grid-cols-2">
              <div>
                <dt class="text-xs text-muted-foreground">{{ t('stuck.fall.channel') }}</dt>
                <dd><RouterLink :to="`/streams/${s.stream_id}`" class="font-medium hover:underline">{{ s.channel || `#${s.stream_id}` }}</RouterLink></dd>
              </div>
              <div v-for="f in facts(s)" :key="f.k">
                <dt class="text-xs text-muted-foreground">{{ t(`stuck.fall.${f.k}`) }}</dt>
                <dd class="tabular">{{ f.v }}</dd>
              </div>
            </dl>
            <p v-if="!s.play" class="text-xs text-muted-foreground">{{ t('stuck.fall.notMeasured') }}</p>
          </div>
        </details>
      </li>
    </ul>
    <Button v-if="rows.length > shown" variant="outline" class="mt-3 h-10 md:h-8" @click="shown += PAGE">{{ t('stuck.fall.more') }}</Button>
  </section>
</template>
