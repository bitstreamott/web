<script setup lang="ts">
import { Plus, Trash2 } from '@lucide/vue'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import type { ScheduledRestart } from '@/api/types'
import { Button } from '@/components/ui/button'
import { Switch } from '@/components/ui/switch'

/**
 * Restart of a channel on a schedule: every X hours, or at times on weekdays (panel
 * timezone). Null is off. Used by the channel editor and by mass edit. What it emits is
 * always valid: a time keeps at least one day and a full hour.
 */
const props = defineProps<{ modelValue: ScheduledRestart | null; noProcess?: boolean }>()
const emit = defineEmits<{ 'update:modelValue': [v: ScheduledRestart | null] }>()
const { t, locale } = useI18n()

type Mode = 'off' | 'every' | 'times'
const modes: Mode[] = ['off', 'every', 'times']
const mode = computed<Mode>(() => (!props.modelValue ? 'off' : props.modelValue.every_hours ? 'every' : 'times'))
const times = computed(() => props.modelValue?.times ?? [])
const only = computed(() => !!props.modelValue?.ffmpeg_only)

const newTime = () => ({ days: [0, 1, 2, 3, 4, 5, 6], at: '04:30' })
function setMode(m: Mode) {
  if (m === mode.value) return
  if (m === 'off') emit('update:modelValue', null)
  else if (m === 'every') emit('update:modelValue', { every_hours: 24, times: [], ffmpeg_only: only.value })
  else emit('update:modelValue', { every_hours: 0, times: [newTime()], ffmpeg_only: only.value })
}
const patch = (v: Partial<ScheduledRestart>) => emit('update:modelValue', { ...props.modelValue!, ...v })
function setHours(e: Event) {
  const el = e.target as HTMLInputElement
  const n = Math.min(720, Math.max(1, Math.round(Number(el.value)) || 1))
  el.value = String(n)
  patch({ every_hours: n })
}
const setTimes = (i: number, v: Partial<{ days: number[]; at: string }>) => patch({ times: times.value.map((x, j) => (j === i ? { ...x, ...v } : x)) })
function toggleDay(i: number, d: number) {
  const days = times.value[i]!.days
  const next = days.includes(d) ? days.filter((x) => x !== d) : [...days, d].sort()
  if (next.length) setTimes(i, { days: next })
}
function setAt(i: number, e: Event) {
  const el = e.target as HTMLInputElement
  if (el.value) setTimes(i, { at: el.value.slice(0, 5) })
  else el.value = times.value[i]!.at
}
const remove = (i: number) => (times.value.length > 1 ? patch({ times: times.value.filter((_, j) => j !== i) }) : setMode('off'))

// 2026-12-13 is a Sunday: index 0 to 6 as the API counts days.
const dayNames = computed(() =>
  Array.from({ length: 7 }, (_, d) => new Intl.DateTimeFormat(locale.value, { weekday: 'short' }).format(new Date(2026, 11, 13 + d))),
)
</script>

<template>
  <div class="flex flex-col gap-3">
    <div class="flex flex-wrap gap-1" role="radiogroup" :aria-label="t('content.scheduledRestart.label')">
      <Button v-for="m in modes" :key="m" type="button" size="sm" role="radio" :aria-checked="mode === m" :variant="mode === m ? 'default' : 'outline'" @click="setMode(m)">
        {{ t(`content.scheduledRestart.mode.${m}`) }}
      </Button>
    </div>

    <label v-if="mode === 'every'" class="flex flex-wrap items-center gap-2 text-sm">
      {{ t('content.scheduledRestart.every') }}
      <input type="number" min="1" max="720" :value="modelValue?.every_hours" class="h-9 w-20 rounded-md border bg-transparent px-2" @change="setHours" />
      {{ t('content.scheduledRestart.hours') }}
    </label>

    <template v-if="mode === 'times'">
      <div v-for="(w, i) in times" :key="i" class="flex flex-col gap-2 rounded-md border p-3">
        <div class="flex flex-wrap gap-1" role="group" :aria-label="t('content.hotStandby.days')">
          <button
            v-for="(name, d) in dayNames"
            :key="d"
            type="button"
            :aria-pressed="w.days.includes(d)"
            class="h-9 min-w-11 rounded-md border px-2 text-[13px] capitalize"
            :class="w.days.includes(d) ? 'border-primary bg-primary text-primary-foreground' : 'text-muted-foreground'"
            @click="toggleDay(i, d)"
          >
            {{ name }}
          </button>
        </div>
        <div class="flex items-end gap-2">
          <label class="flex flex-col gap-1 text-[13px]">
            {{ t('content.scheduledRestart.at') }}
            <input :value="w.at" type="time" class="h-9 rounded-md border bg-transparent px-2" @change="(e) => setAt(i, e)" />
          </label>
          <Button type="button" variant="ghost" size="icon" class="ms-auto" :aria-label="t('content.hotStandby.remove')" @click="remove(i)"><Trash2 /></Button>
        </div>
      </div>
      <Button v-if="times.length < 28" type="button" variant="outline" size="sm" class="self-start" @click="patch({ times: [...times, newTime()] })"><Plus /> {{ t('content.hotStandby.add') }}</Button>
    </template>

    <label v-if="mode !== 'off' && !noProcess" class="flex items-start justify-between gap-4">
      <span>
        <span class="block text-sm font-medium">{{ t('content.scheduledRestart.only') }}</span>
        <span class="block text-[13px] text-muted-foreground">{{ t(only ? 'content.scheduledRestart.onlyHint' : 'content.scheduledRestart.fullHint') }}</span>
      </span>
      <Switch class="mt-0.5" :model-value="only" @update:model-value="(v: boolean) => patch({ ffmpeg_only: v })" />
    </label>
  </div>
</template>
