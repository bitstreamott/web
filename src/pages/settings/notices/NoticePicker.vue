<script setup lang="ts">
import { useQuery } from '@tanstack/vue-query'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { noticesApi, REASONS, type NoticeChoice, type NoticeChoices, type NoticeReason } from '@/api/notices'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'

/**
 * Which video each notice shows. mode panel: the choice for every channel; channel: a
 * reason left out follows the panel; bulk: a reason left out stays as it is and null goes
 * back to the panel's.
 */
const props = defineProps<{ modelValue: NoticeChoices; mode: 'panel' | 'channel' | 'bulk'; disabled?: boolean }>()
const emit = defineEmits<{ 'update:modelValue': [v: NoticeChoices]; change: [reason: NoticeReason, c: NoticeChoice] }>()
const { t } = useI18n()
const videos = useQuery({ queryKey: ['notice-videos'], queryFn: noticesApi.videos, meta: { silent: true } })

const first = computed(() => ({ panel: [], channel: ['panel'], bulk: ['keep', 'panel'] })[props.mode])
const options = computed(() => [
  ...first.value.map((v) => ({ value: v, label: t(`notices.pick.${v}`) })),
  { value: 'builtin', label: t('notices.pick.builtin') },
  ...(videos.data.value ?? []).filter((v) => v.playable || v.status !== 'failed').map((v) => ({ value: String(v.id), label: v.name })),
  { value: 'off', label: t('notices.pick.off') },
])
function current(r: NoticeReason) {
  const c = props.modelValue[r]
  if (c === undefined) return first.value[0] ?? 'builtin'
  if (c === null) return props.mode === 'panel' ? 'builtin' : 'panel'
  return c.off ? 'off' : c.video_id ? String(c.video_id) : 'builtin'
}
function set(r: NoticeReason, v: string) {
  const next = { ...props.modelValue }
  if (v === first.value[0]) delete next[r]
  else next[r] = v === 'panel' ? null : v === 'off' ? { off: true } : { video_id: v === 'builtin' ? 0 : Number(v) }
  emit('update:modelValue', next)
  emit('change', r, next[r] ?? null)
}
</script>

<template>
  <div class="flex flex-col divide-y">
    <div v-for="r in REASONS" :key="r" class="grid items-center gap-2 py-3 first:pt-0 last:pb-0" :class="mode !== 'bulk' && 'sm:grid-cols-[minmax(0,1fr)_18rem]'">
      <div class="min-w-0">
        <p :id="`notice-${mode}-${r}`" class="text-sm font-medium">{{ t(`notices.reason.${r}.name`) }}</p>
        <p v-if="mode !== 'bulk'" class="text-[13px] text-muted-foreground">{{ t(`notices.reason.${r}.when`) }}</p>
      </div>
      <div class="flex min-w-0 items-center gap-2">
        <Select :model-value="current(r)" :disabled="disabled" @update:model-value="(v) => set(r, String(v))">
          <SelectTrigger class="h-11 w-full min-w-0 md:h-9" :aria-labelledby="`notice-${mode}-${r}`"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem v-for="o in options" :key="o.value" :value="o.value">{{ o.label }}</SelectItem>
          </SelectContent>
        </Select>
        <slot name="after" :reason="r" :value="current(r)" />
      </div>
    </div>
  </div>
</template>
