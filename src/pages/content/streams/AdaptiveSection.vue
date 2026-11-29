<script setup lang="ts">
import { ArrowDown, ArrowUp, X } from '@lucide/vue'
import { useQuery } from '@tanstack/vue-query'
import { useField } from 'vee-validate'
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { streamsApi } from '@/api/content'
import type { Stream } from '@/api/types'
import { Button } from '@/components/ui/button'
import { QK } from '../shared/lib'
import SearchSelect from '../shared/SearchSelect.vue'

/**
 * Adaptive HLS (XC_VM adaptive_link): other live channels offered as qualities of this one.
 * The channel's .m3u8 then becomes a master playlist and players switch quality on their own.
 * Copy only: each quality is a channel that already exists, usually a sub channel.
 */
const props = defineProps<{ streamId: number | null; subs: Stream[] }>()
const { t } = useI18n()
const { value: ids } = useField<number[]>('adaptive_variants')

const list = computed(() => ids.value ?? [])
const names = ref(new Map<number, string>())
const known = useQuery({
  queryKey: computed(() => [QK, 'adaptive-names', list.value]),
  queryFn: () =>
    Promise.all(
      list.value.map((id) =>
        streamsApi.get(id).then(
          (s) => [id, s.name] as const,
          () => [id, ''] as const,
        ),
      ),
    ),
  enabled: computed(() => list.value.length > 0),
  staleTime: 60_000,
  meta: { silent: true },
})
const nameOf = (id: number) =>
  names.value.get(id) ||
  props.subs.find((s) => s.id === id)?.name ||
  known.data.value?.find(([k]) => k === id)?.[1] ||
  t('content.adaptive.channelN', { id })

const findStreams = (q: string) =>
  streamsApi
    .list({ q, per_page: 20 })
    .then((r) => r.data.filter((s) => !list.value.includes(s.id)).map((s) => ({ value: s.id, label: s.name, hint: `#${s.id}` })))
const pick = ref<number | null>(null)
function add(o: { value: number; label: string }) {
  names.value.set(o.value, o.label)
  if (!list.value.includes(o.value) && list.value.length < 10) ids.value = [...list.value, o.value]
  pick.value = null
}
const remove = (id: number) => (ids.value = list.value.filter((x) => x !== id))
function move(i: number, d: number) {
  const next = [...list.value]
  const [x] = next.splice(i, 1)
  next.splice(i + d, 0, x!)
  ids.value = next
}
const canFill = computed(() => props.subs.some((s) => !list.value.includes(s.id)))
const fillFromSubs = () => (ids.value = [...new Set([...list.value, ...props.subs.map((s) => s.id)])].slice(0, 10))
</script>

<template>
  <div class="space-y-3">
    <p v-if="!list.length" class="text-sm text-muted-foreground">{{ t('content.adaptive.empty') }}</p>
    <ul v-else class="divide-y rounded-lg border" :aria-label="t('content.adaptive.title')">
      <li v-for="(id, i) in list" :key="id" class="flex items-center gap-2 px-3 py-2 text-sm">
        <span class="min-w-0 flex-1 truncate">{{ nameOf(id) }} <span class="text-muted-foreground">#{{ id }}</span></span>
        <Button variant="ghost" size="icon" :disabled="i === 0" :aria-label="t('content.adaptive.up', { name: nameOf(id) })" @click="move(i, -1)"><ArrowUp /></Button>
        <Button variant="ghost" size="icon" :disabled="i === list.length - 1" :aria-label="t('content.adaptive.down', { name: nameOf(id) })" @click="move(i, 1)"><ArrowDown /></Button>
        <Button variant="ghost" size="icon" :aria-label="t('content.adaptive.remove', { name: nameOf(id) })" @click="remove(id)"><X /></Button>
      </li>
    </ul>
    <div class="flex flex-col gap-2 sm:flex-row sm:items-center">
      <SearchSelect
        id="adaptive-add"
        v-model="pick"
        class="min-w-0 flex-1"
        cache-key="adaptive-streams"
        :fetch="findStreams"
        :aria-label="t('content.adaptive.add')"
        :placeholder="t('content.adaptive.add')"
        @pick="add"
      />
      <Button v-if="canFill" variant="outline" @click="fillFromSubs">{{ t('content.adaptive.fromSubs', { n: subs.length }) }}</Button>
    </div>
    <p class="text-[13px] text-muted-foreground">{{ t('content.adaptive.order') }}</p>
    <p v-if="list.length && streamId == null" class="text-[13px] text-muted-foreground">{{ t('content.dash.saveHint') }}</p>
  </div>
</template>
