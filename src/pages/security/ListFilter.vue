<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'

/** Toolbar filter. Empty string means "all". The label stays visible inside the trigger. */
const props = defineProps<{ label: string; options: { value: string; label: string }[]; allLabel?: string }>()
const model = defineModel<string>({ default: '' })
const { t } = useI18n()
const ALL = '__all'
const all = computed(() => props.allLabel ?? t('ops.common.all'))
const current = computed(() => props.options.find((o) => o.value === model.value)?.label ?? all.value)
</script>

<template>
  <Select :model-value="model || ALL" @update:model-value="(v) => (model = v === ALL ? '' : String(v))">
    <SelectTrigger :aria-label="label" :class="['h-10 max-w-60 md:h-8', model && 'border-primary/40 bg-accent/40']">
      <SelectValue>
        <span class="text-muted-foreground">{{ label }}:</span> <span class="truncate">{{ current }}</span>
      </SelectValue>
    </SelectTrigger>
    <SelectContent class="max-h-72">
      <SelectItem :value="ALL">{{ all }}</SelectItem>
      <SelectItem v-for="o in options" :key="o.value" :value="o.value">{{ o.label }}</SelectItem>
    </SelectContent>
  </Select>
</template>
