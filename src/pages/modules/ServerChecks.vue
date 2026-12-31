<script setup lang="ts">
import { useQuery } from '@tanstack/vue-query'
import { computed, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { opsNodesApi } from '@/api/ops'
import type { Module } from '@/api/types'
import QueryError from '@/components/common/QueryError.vue'
import { Checkbox } from '@/components/ui/checkbox'
import { Skeleton } from '@/components/ui/skeleton'

/** The servers a plugin with a part for servers goes to, with its state on each one. */
const ids = defineModel<number[]>({ required: true })
const props = defineProps<{ states?: Module['nodes'] }>()
const { t } = useI18n()
const nodes = useQuery({ queryKey: ['nodes', 'all'], queryFn: () => opsNodesApi.list({ per_page: 200 }).then((r) => r.data), meta: { silent: true } })
const list = computed(() => (nodes.data.value ?? []).filter((n) => n.role !== 'proxy'))
const stateOf = (id: number) => props.states?.find((s) => s.id === id)
// Installing with one server: nothing to choose, it comes marked.
watch(
  [list, ids],
  () => {
    if (!props.states && list.value.length === 1 && !ids.value.length) ids.value = [list.value[0]!.id]
  },
  { immediate: true },
)
const toggle = (id: number, on: boolean) => (ids.value = on ? [...ids.value, id] : ids.value.filter((x) => x !== id))
</script>

<template>
  <QueryError v-if="nodes.error.value" compact :error="nodes.error.value" @retry="nodes.refetch()" />
  <Skeleton v-else-if="nodes.isPending.value" class="h-12" />
  <p v-else-if="!list.length" class="text-sm text-muted-foreground">{{ t('modules.servers.none') }}</p>
  <ul v-else class="divide-y rounded-lg border">
    <li v-for="n in list" :key="n.id">
      <label class="flex min-h-11 items-center gap-3 px-3 py-2 text-sm">
        <Checkbox :model-value="ids.includes(n.id)" @update:model-value="(v) => toggle(n.id, v === true)" />
        <span class="min-w-0 flex-1 break-words">
          {{ n.name || n.hostname || `#${n.id}` }}
          <span v-if="stateOf(n.id)?.error" class="block text-xs break-words text-destructive">{{ stateOf(n.id)!.error }}</span>
        </span>
        <span v-if="stateOf(n.id)" :class="['shrink-0 text-xs', stateOf(n.id)!.state === 'ready' ? 'text-success' : 'text-muted-foreground']">{{ t(`modules.servers.state.${stateOf(n.id)!.state}`) }}</span>
        <span v-else-if="n.status !== 'online'" class="shrink-0 text-xs text-muted-foreground">{{ t('modules.servers.state.offline') }}</span>
      </label>
    </li>
  </ul>
</template>
