<script setup lang="ts">
import { computed, reactive, useId, watch } from 'vue'
import { modText, moduleSlot, type SourceRef } from './sdk'
import ModuleField from './ModuleField.vue'

/** Fields added by modules to one source of a channel (slot form:source), in one line. Same life as ModuleFormFields. */
const props = defineProps<{ source: SourceRef }>()
const uid = useId()
const all = computed(() => moduleSlot('form:source'))
const fields = computed(() =>
  all.value.filter((f) => {
    try {
      return !f.def.when || f.def.when(props.source)
    } catch (e) {
      console.warn(`Bitstream module ${f.module}: when failed`, e)
      return false
    }
  }),
)
const values = reactive<Record<string, unknown>>({})
const loaded = reactive<Record<string, unknown>>({})

watch(
  all,
  (list) => {
    for (const f of list) {
      if (f.key in values) continue
      values[f.key] = loaded[f.key] = ''
      if (props.source.streamId == null || props.source.sourceId == null || !f.def.load) continue
      f.def.load({ ...props.source }).then(
        (v) => (values[f.key] = loaded[f.key] = v ?? ''),
        (e) => console.warn(`Bitstream module ${f.module}: load failed`, e),
      )
    }
  },
  { immediate: true },
)
const dirty = computed(() => fields.value.some((f) => JSON.stringify(values[f.key]) !== JSON.stringify(loaded[f.key])))

/** Saves the fields shown. Rejects with the first failure after trying all of them. */
async function save(source: SourceRef & { streamId: number }) {
  const results = await Promise.allSettled(
    fields.value.map(async (f) => {
      const v = values[f.key]
      await f.def.save(source, v)
      loaded[f.key] = v
    }),
  )
  const bad = results.find((r) => r.status === 'rejected')
  if (bad?.status === 'rejected') throw bad.reason
}
defineExpose({ save, dirty })
</script>

<template>
  <div v-for="f in fields" :key="f.key" class="flex min-w-0 items-center gap-1.5 text-xs" :title="f.def.description && modText(f.module, f.def.description)">
    <label v-if="f.def.label" :for="`${uid}-${f.key}`" class="text-muted-foreground">{{ modText(f.module, f.def.label) }}</label>
    <ModuleField :id="`${uid}-${f.key}`" v-model="values[f.key]" :field="f" :source="source" compact />
  </div>
</template>
