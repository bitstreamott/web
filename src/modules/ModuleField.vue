<script setup lang="ts">
import { ref } from 'vue'
import { Input } from '@/components/ui/input'
import { modText, type Entry, type FieldOption, type FieldView, type SourceRef } from './sdk'
import ModuleView from './ModuleView.vue'

/** The control of one module field: a select, the module's component or a text input. */
const props = defineProps<{ field: Entry<FieldView>; id: string; source?: SourceRef; compact?: boolean }>()
const value = defineModel<unknown>()

const options = ref<FieldOption[]>([])
const { options: given } = props.field.def
if (typeof given === 'function')
  Promise.resolve()
    .then(given)
    .then(
      (o) => (options.value = o),
      (e) => console.warn(`Bitstream module ${props.field.module}: options failed`, e),
    )
else if (given) options.value = given
</script>

<template>
  <ModuleView v-if="field.def.component" :id="id" :component="field.def.component" :model-value="value" v-bind="source ? { source } : {}" @update:model-value="(v: unknown) => (value = v)" />
  <select
    v-else-if="field.def.options"
    :id="id"
    :value="String(value ?? '')"
    :class="['max-w-full rounded-md border border-input bg-card px-2 text-foreground outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 dark:bg-input/30', compact ? 'h-10 text-xs md:h-7' : 'h-11 text-sm md:h-9']"
    @change="value = ($event.target as HTMLSelectElement).value"
  >
    <!-- A saved value that is not on the list any more stays visible. -->
    <option v-if="!options.some((o) => o.value === String(value ?? ''))" :value="String(value ?? '')">{{ String(value ?? '') }}</option>
    <option v-for="o in options" :key="o.value" :value="o.value">{{ modText(field.module, o.label) }}</option>
  </select>
  <Input v-else :id="id" :model-value="String(value ?? '')" autocomplete="off" :class="compact && 'h-10 w-48 md:h-7 md:text-xs'" @update:model-value="(v) => (value = v)" />
</template>
