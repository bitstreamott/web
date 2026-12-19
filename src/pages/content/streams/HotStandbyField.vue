<script setup lang="ts">
import { CalendarClock, Plus, Trash2 } from '@lucide/vue'
import { useField } from 'vee-validate'
import { computed, reactive, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { errorMessage } from '@/api/errors'
import { streamsApi } from '@/api/content'
import type { ProbeResult, StandbyWindow } from '@/api/types'
import ResponsiveDialog from '@/components/common/ResponsiveDialog.vue'
import { Button } from '@/components/ui/button'
import { Switch } from '@/components/ui/switch'

/**
 * Warm backup: a second source runs in the background and goes on air at once when the
 * first stops. Needs two sources. "Horários" limits it to weekly ranges (panel timezone).
 * "Conferir fontes" probes the saved sources: an instant switch needs the same format.
 */
const props = defineProps<{ streamId?: number; sources: { id?: number }[] }>()
const { t, locale } = useI18n()

const { value: on, setValue: setOn } = useField<boolean>('hot_standby')
const { value: schedule, setValue: setSchedule } = useField<StandbyWindow[]>('hot_standby_schedule')
const enough = computed(() => props.sources.length > 1)

// 2026-12-13 is a Sunday: index 0 to 6 as the API counts days.
const dayNames = computed(() =>
  Array.from({ length: 7 }, (_, d) => new Intl.DateTimeFormat(locale.value, { weekday: 'short' }).format(new Date(2026, 11, 13 + d))),
)
const summary = computed(() => {
  const ws = schedule.value ?? []
  if (!ws.length) return t('content.hotStandby.always')
  return ws.map((w) => `${[...w.days].sort().map((d) => dayNames.value[d]).join(', ')} ${w.from} ${t('content.hotStandby.to')} ${w.to}`).join(' · ')
})

const open = ref(false)
const draft = ref<StandbyWindow[]>([])
const draftError = ref('')
function openSchedule() {
  draft.value = (schedule.value ?? []).map((w) => ({ ...w, days: [...w.days] }))
  if (!draft.value.length) draft.value.push({ days: [1, 2, 3, 4, 5], from: '18:00', to: '24:00' })
  draftError.value = ''
  open.value = true
}
function toggleDay(w: StandbyWindow, d: number) {
  w.days = w.days.includes(d) ? w.days.filter((x) => x !== d) : [...w.days, d].sort()
}
function saveSchedule() {
  if (draft.value.some((w) => !w.days.length || !w.from || !w.to)) {
    draftError.value = t('content.hotStandby.rangeInvalid')
    return
  }
  setSchedule(draft.value)
  open.value = false
}
function always() {
  setSchedule([])
  open.value = false
}

// Format check: probe each saved source, one at a time (each probe holds a provider connection).
type Row = { pos: number; loading: boolean; result?: ProbeResult; error?: string }
const rows = reactive<Row[]>([])
const checking = ref(false)
const fmt = (r?: ProbeResult) => {
  const v = r?.video?.[0]
  const a = r?.audio?.[0]
  return { video: v?.codec ?? '', size: v?.width && v?.height ? `${v.width}x${v.height}` : '', fps: v?.fps ? String(Math.round(v.fps * 100) / 100) : '', audio: a?.codec ?? '' }
}
const base = computed(() => fmt(rows.find((r) => r.result?.ok)?.result))
/** Codecs must match for the instant switch; a different size or frame rate only warns. */
const verdict = (r: Row) => {
  if (!r.result?.ok) return ''
  const f = fmt(r.result)
  const b = base.value
  if (f.video !== b.video || f.audio !== b.audio) return 'codec'
  if (f.size !== b.size || f.fps !== b.fps) return 'size'
  return 'same'
}
async function check() {
  if (props.streamId == null) return
  checking.value = true
  rows.splice(0, rows.length, ...props.sources.map((_, pos) => ({ pos, loading: true })))
  for (const row of rows) {
    const s = props.sources[row.pos]
    try {
      if (!s?.id) throw new Error(t('content.hotStandby.saveFirst'))
      row.result = await streamsApi.probe(props.streamId, s.id)
    } catch (e) {
      row.error = errorMessage(e)
    }
    row.loading = false
  }
  checking.value = false
}
</script>

<template>
  <div class="flex flex-col gap-3">
    <label class="flex items-start justify-between gap-4">
      <span>
        <span class="block text-sm font-medium">{{ t('content.hotStandby.label') }}</span>
        <span class="block text-[13px] text-muted-foreground">{{ enough ? t('content.hotStandby.hint') : t('content.hotStandby.needTwo') }}</span>
      </span>
      <Switch class="mt-0.5" :model-value="!!on && enough" :disabled="!enough" @update:model-value="(v: boolean) => setOn(v)" />
    </label>

    <div v-if="on && enough" class="flex flex-col gap-3 rounded-md border p-3">
      <div class="flex flex-wrap items-center justify-between gap-2">
        <span class="text-[13px]"><span class="font-medium">{{ t('content.hotStandby.schedule') }}:</span> {{ summary }}</span>
        <Button type="button" variant="outline" size="sm" @click="openSchedule"><CalendarClock /> {{ t('content.hotStandby.schedule') }}</Button>
      </div>

      <div class="flex flex-col gap-2">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <span class="text-[13px] text-muted-foreground">{{ t('content.hotStandby.checkHint') }}</span>
          <Button type="button" variant="outline" size="sm" :disabled="checking || streamId == null" @click="check">{{ t('content.hotStandby.check') }}</Button>
        </div>
        <p v-if="streamId == null" class="text-[13px] text-muted-foreground">{{ t('content.hotStandby.saveFirst') }}</p>
        <div v-if="rows.length" class="overflow-x-auto">
          <table class="w-full text-[13px]">
            <thead class="text-left text-muted-foreground">
              <tr>
                <th class="py-1 pr-3 font-medium">{{ t('content.hotStandby.col.source') }}</th>
                <th class="py-1 pr-3 font-medium">{{ t('content.hotStandby.col.video') }}</th>
                <th class="py-1 pr-3 font-medium">{{ t('content.hotStandby.col.size') }}</th>
                <th class="py-1 pr-3 font-medium">{{ t('content.hotStandby.col.fps') }}</th>
                <th class="py-1 pr-3 font-medium">{{ t('content.hotStandby.col.audio') }}</th>
                <th class="py-1 font-medium">{{ t('content.hotStandby.col.result') }}</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="r in rows" :key="r.pos" class="border-t">
                <td class="py-1 pr-3">{{ r.pos + 1 }}</td>
                <template v-if="r.loading"><td colspan="5" class="py-1 text-muted-foreground">{{ t('content.hotStandby.testing') }}</td></template>
                <template v-else-if="!r.result?.ok"><td colspan="5" class="py-1 text-destructive">{{ r.error || t('content.hotStandby.failed') }}</td></template>
                <template v-else>
                  <td class="py-1 pr-3 font-mono">{{ fmt(r.result).video || '?' }}</td>
                  <td class="py-1 pr-3 font-mono">{{ fmt(r.result).size || '?' }}</td>
                  <td class="py-1 pr-3 font-mono">{{ fmt(r.result).fps || '?' }}</td>
                  <td class="py-1 pr-3 font-mono">{{ fmt(r.result).audio || '?' }}</td>
                  <td
                    class="py-1"
                    :class="{ 'text-success': verdict(r) === 'same', 'text-warning': verdict(r) === 'size', 'text-destructive': verdict(r) === 'codec' }"
                  >
                    {{ t(`content.hotStandby.verdict.${verdict(r)}`) }}
                  </td>
                </template>
              </tr>
            </tbody>
          </table>
        </div>
      </div>
    </div>

    <ResponsiveDialog v-model:open="open" :title="t('content.hotStandby.schedule')" :description="t('content.hotStandby.scheduleHint')" class="sm:max-w-lg">
      <div class="flex flex-col gap-3">
        <div v-for="(w, i) in draft" :key="i" class="flex flex-col gap-2 rounded-md border p-3">
          <div class="flex flex-wrap gap-1" role="group" :aria-label="t('content.hotStandby.days')">
            <button
              v-for="(name, d) in dayNames"
              :key="d"
              type="button"
              :aria-pressed="w.days.includes(d)"
              class="h-9 min-w-11 rounded-md border px-2 text-[13px] capitalize"
              :class="w.days.includes(d) ? 'border-primary bg-primary text-primary-foreground' : 'text-muted-foreground'"
              @click="toggleDay(w, d)"
            >
              {{ name }}
            </button>
          </div>
          <div class="flex flex-wrap items-end gap-2">
            <label class="flex flex-col gap-1 text-[13px]">
              {{ t('content.hotStandby.from') }}
              <input v-model="w.from" type="time" class="h-9 rounded-md border bg-transparent px-2" />
            </label>
            <label class="flex flex-col gap-1 text-[13px]">
              {{ t('content.hotStandby.until') }}
              <input :value="w.to === '24:00' ? '00:00' : w.to" type="time" class="h-9 rounded-md border bg-transparent px-2" @input="(e) => (w.to = (e.target as HTMLInputElement).value === '00:00' ? '24:00' : (e.target as HTMLInputElement).value)" />
            </label>
            <Button type="button" variant="ghost" size="icon" class="ms-auto" :aria-label="t('content.hotStandby.remove')" @click="draft.splice(i, 1)"><Trash2 /></Button>
          </div>
        </div>
        <p class="text-[13px] text-muted-foreground">{{ t('content.hotStandby.midnight') }}</p>
        <Button type="button" variant="outline" size="sm" class="self-start" @click="draft.push({ days: [0, 1, 2, 3, 4, 5, 6], from: '00:00', to: '24:00' })"><Plus /> {{ t('content.hotStandby.add') }}</Button>
        <p v-if="draftError" class="text-[13px] text-destructive">{{ draftError }}</p>
      </div>
      <template #footer>
        <Button type="button" variant="outline" @click="always">{{ t('content.hotStandby.useAlways') }}</Button>
        <Button type="button" @click="saveSchedule">{{ t('content.hotStandby.save') }}</Button>
      </template>
    </ResponsiveDialog>
  </div>
</template>
