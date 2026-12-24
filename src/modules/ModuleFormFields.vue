<script setup lang="ts">
import { computed, reactive, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { modText, moduleSlot } from './sdk'
import ModuleField from './ModuleField.vue'

/**
 * Form fields added by modules (slots form:line and form:stream). Values load with each field's load(id);
 * the page calls save(id) after its own save succeeded. Renders nothing when no module adds a field.
 */
const props = defineProps<{ form: 'line' | 'stream'; entityId?: number; bare?: boolean }>()
const { t } = useI18n()
const fields = computed(() => moduleSlot(`form:${props.form}`))
const values = reactive<Record<string, unknown>>({})
const loaded = reactive<Record<string, unknown>>({})

watch(
  [() => props.entityId, fields],
  ([id, list]) => {
    for (const f of list) {
      if (!(f.key in values)) values[f.key] = loaded[f.key] = ''
      if (id != null && f.def.load)
        f.def.load(id).then(
          (v) => (values[f.key] = loaded[f.key] = v ?? ''),
          (e) => console.warn(`Bitstream module ${f.module}: load failed`, e),
        )
    }
  },
  { immediate: true },
)

/** Saves every module field. Rejects with the first failure after trying all of them. */
async function save(id: number) {
  const results = await Promise.allSettled(
    fields.value.map(async (f) => {
      const v = values[f.key]
      await f.def.save(id, v)
      loaded[f.key] = v
    }),
  )
  const bad = results.find((r) => r.status === 'rejected')
  if (bad?.status === 'rejected') throw bad.reason
}
const dirty = computed(() => fields.value.some((f) => JSON.stringify(values[f.key]) !== JSON.stringify(loaded[f.key])))
defineExpose({ save, dirty })
</script>

<template>
  <template v-if="bare">
    <div v-if="fields.length" class="grid gap-4 sm:grid-cols-2">
      <div v-for="f in fields" :key="f.key" class="flex flex-col gap-1.5">
        <label v-if="f.def.label" :for="f.key" class="text-sm font-medium">{{ modText(f.module, f.def.label) }}</label>
        <ModuleField :id="f.key" v-model="values[f.key]" :field="f" />
        <p v-if="f.def.description" class="text-[13px] text-muted-foreground">{{ modText(f.module, f.def.description) }}</p>
      </div>
    </div>
  </template>
  <Card v-else-if="fields.length">
    <CardHeader>
      <CardTitle>{{ t('modules.fieldsTitle') }}</CardTitle>
      <CardDescription>{{ t('modules.fieldsHint') }}</CardDescription>
    </CardHeader>
    <CardContent class="grid gap-4 sm:grid-cols-2">
      <div v-for="f in fields" :key="f.key" class="flex flex-col gap-1.5">
        <label v-if="f.def.label" :for="f.key" class="text-sm font-medium">{{ modText(f.module, f.def.label) }}</label>
        <ModuleField :id="f.key" v-model="values[f.key]" :field="f" />
        <p v-if="f.def.description" class="text-[13px] text-muted-foreground">{{ modText(f.module, f.def.description) }}</p>
      </div>
    </CardContent>
  </Card>
</template>
