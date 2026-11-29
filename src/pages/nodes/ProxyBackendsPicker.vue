<script setup lang="ts">
import { useQuery } from '@tanstack/vue-query'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { opsNodesApi } from '@/api/ops'
import { Checkbox } from '@/components/ui/checkbox'

/** Checkbox list of the servers a proxy fronts (proxies and the proxy itself are left out). */
const model = defineModel<number[]>({ default: () => [] })
const props = defineProps<{ self?: number; invalid?: boolean }>()
const { t } = useI18n()

const nodes = useQuery({ queryKey: ['nodes', { per_page: 200 }], queryFn: () => opsNodesApi.list({ per_page: 200 }), meta: { silent: true } })
const options = computed(() => (nodes.data.value?.data ?? []).filter((n) => n.role !== 'proxy' && n.id !== props.self))

function toggle(id: number, on: boolean) {
  model.value = on ? [...new Set([...model.value, id])] : model.value.filter((x) => x !== id)
}
</script>

<template>
  <fieldset class="flex flex-col gap-1.5" :aria-invalid="invalid">
    <legend class="mb-1.5 text-sm font-medium">{{ t('ops.nodes.proxy.backends') }}</legend>
    <p v-if="!nodes.isPending.value && !options.length" class="text-sm text-muted-foreground">{{ t('ops.nodes.proxy.noBackends') }}</p>
    <ul v-else class="grid gap-1 rounded-lg border p-2 sm:grid-cols-2" :class="invalid && 'border-destructive'">
      <li v-for="n in options" :key="n.id">
        <label class="flex min-h-10 items-center gap-2 rounded-md px-2 text-sm hover:bg-muted md:min-h-8">
          <Checkbox :model-value="model.includes(n.id)" @update:model-value="(v) => toggle(n.id, v === true)" />
          <span class="truncate">{{ n.name || n.hostname }}</span>
          <span v-if="n.require_proxy" class="ml-auto text-xs text-muted-foreground">{{ t('ops.nodes.proxy.requires') }}</span>
        </label>
      </li>
    </ul>
    <p class="text-[13px] text-muted-foreground">{{ t('ops.nodes.proxy.backendsHint') }}</p>
  </fieldset>
</template>
