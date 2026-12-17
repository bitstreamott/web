<script setup lang="ts">
import { useField } from 'vee-validate'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { Checkbox } from '@/components/ui/checkbox'
import { useNodes } from './lib'

/**
 * Servers that deliver a movie or the episodes of a series (form field node_ids).
 * None checked: any online server. Proxies are left out: they only front other servers.
 */
const props = defineProps<{ name?: string; label: string; hint: string }>()
const { t } = useI18n()
const field = useField<number[]>(() => props.name ?? 'node_ids')
const nodes = useNodes()
const servers = computed(() => (nodes.data.value ?? []).filter((n) => n.role !== 'proxy'))
const ids = computed(() => field.value.value ?? [])
function toggle(id: number, on: boolean) {
  const rest = ids.value.filter((x) => x !== id)
  field.setValue(on ? [...rest, id] : rest)
}
</script>

<template>
  <fieldset class="flex flex-col gap-1.5">
    <legend class="mb-1 text-sm font-medium">{{ label }}</legend>
    <p class="text-[13px] text-muted-foreground">{{ hint }}</p>
    <div v-if="servers.length" class="flex flex-wrap gap-x-5">
      <label v-for="n in servers" :key="n.id" class="flex min-h-10 items-center gap-2 text-sm">
        <Checkbox :model-value="ids.includes(n.id)" @update:model-value="(v) => toggle(n.id, v === true)" /> {{ n.name || n.hostname }}
      </label>
    </div>
    <p v-else class="text-[13px] text-muted-foreground">{{ t('content.vod.serversNone') }}</p>
    <p v-if="servers.length && !ids.length" class="text-[13px] font-medium" role="status">{{ t('content.vod.serversAny') }}</p>
  </fieldset>
</template>
