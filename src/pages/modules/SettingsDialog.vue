<script setup lang="ts">
import { useMutation } from '@tanstack/vue-query'
import { computed, reactive, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { toast } from 'vue-sonner'
import { ApiError } from '@/api/client'
import { errorMessage } from '@/api/errors'
import { modulesApi } from '@/api/modules'
import type { Module } from '@/api/types'
import ResponsiveDialog from '@/components/common/ResponsiveDialog.vue'
import { Button } from '@/components/ui/button'
import { Switch } from '@/components/ui/switch'
import { modText } from '@/modules/sdk'
import { inputCls } from './words'

/** Settings form built from the module's JSON Schema (string, number, integer, boolean, enum). */
interface Prop {
  type?: 'string' | 'number' | 'integer' | 'boolean'
  title?: string
  description?: string
  default?: unknown
  enum?: unknown[]
  minimum?: number
  maximum?: number
  maxLength?: number
}

const props = defineProps<{ module: Module | null }>()
const emit = defineEmits<{ close: []; saved: [m: Module] }>()
const { t } = useI18n()

const open = computed({ get: () => props.module !== null, set: (v) => !v && emit('close') })
const fields = computed(() => {
  const s = props.module?.settings_schema as { properties?: Record<string, Prop>; required?: string[] } | undefined
  return Object.entries(s?.properties ?? {}).map(([key, p]) => ({ key, p, required: s?.required?.includes(key) ?? false }))
})
const values = reactive<Record<string, string | boolean>>({})
const errors = reactive<Record<string, string>>({})
watch(
  () => props.module,
  (m) => {
    for (const k of Object.keys(values)) delete values[k]
    for (const k of Object.keys(errors)) delete errors[k]
    for (const { key, p } of fields.value) {
      const v = m?.settings[key] ?? p.default
      values[key] = p.type === 'boolean' ? Boolean(v) : v == null ? '' : typeof v === 'string' ? v : JSON.stringify(v)
    }
  },
  { immediate: true },
)

const label = (key: string, p: Prop) => (props.module ? modText(props.module.id, p.title ?? key) : key)

function build(): Record<string, unknown> | null {
  for (const k of Object.keys(errors)) delete errors[k]
  const out: Record<string, unknown> = {}
  for (const { key, p, required } of fields.value) {
    const raw = values[key]
    if (p.type === 'boolean') {
      out[key] = Boolean(raw)
      continue
    }
    const s = String(raw ?? '').trim()
    if (s === '') {
      if (required) errors[key] = t('modules.form.required')
      continue
    }
    if (p.type === 'number' || p.type === 'integer') {
      const n = Number(s)
      if (!Number.isFinite(n) || (p.type === 'integer' && !Number.isInteger(n))) errors[key] = t('modules.form.number')
      else if (p.minimum != null && n < p.minimum) errors[key] = t('modules.form.min', { min: p.minimum })
      else if (p.maximum != null && n > p.maximum) errors[key] = t('modules.form.max', { max: p.maximum })
      out[key] = n
    } else {
      if (p.maxLength != null && s.length > p.maxLength) errors[key] = t('modules.form.maxLength', { max: p.maxLength })
      // Enum values keep their JSON type (a select of numbers sends numbers).
      out[key] = p.enum?.find((e) => String(e) === s) ?? s
    }
  }
  return Object.keys(errors).length ? null : out
}

const save = useMutation({
  mutationFn: (v: Record<string, unknown>) => modulesApi.settings(props.module!.id, v),
  meta: { silent: true },
  onSuccess: (m) => {
    toast.success(t('modules.toast.saved'))
    emit('saved', m)
  },
  onError: (e) => {
    const fields = e instanceof ApiError && e.code === 'validation_failed' ? (e.details as { fields?: Record<string, string> } | undefined)?.fields : undefined
    if (fields) Object.assign(errors, fields)
    else toast.error(errorMessage(e))
  },
})
function submit() {
  const v = build()
  if (v) save.mutate(v)
}
</script>

<template>
  <ResponsiveDialog v-model:open="open" :title="module ? t('modules.form.title', { name: module.name }) : ''">
    <p v-if="!fields.length" class="text-sm text-muted-foreground">{{ t('modules.form.none') }}</p>
    <form v-else id="module-settings" class="flex flex-col gap-4" novalidate @submit.prevent="submit">
      <div v-for="{ key, p } in fields" :key="key" class="flex flex-col gap-1.5">
        <label v-if="p.type === 'boolean'" class="flex items-center gap-2 text-sm font-medium">
          <Switch :model-value="Boolean(values[key])" @update:model-value="(v: boolean) => (values[key] = v)" /> {{ label(key, p) }}
        </label>
        <template v-else>
          <label :for="`ms-${key}`" class="text-sm font-medium">{{ label(key, p) }}</label>
          <select v-if="p.enum" :id="`ms-${key}`" v-model="values[key]" :class="inputCls" :aria-invalid="Boolean(errors[key]) || undefined">
            <option v-for="o in p.enum" :key="String(o)" :value="String(o)">{{ String(o) }}</option>
          </select>
          <input
            v-else
            :id="`ms-${key}`"
            v-model="values[key]"
            :inputmode="p.type === 'number' || p.type === 'integer' ? 'decimal' : undefined"
            :maxlength="p.maxLength"
            autocomplete="off"
            :class="inputCls"
            :aria-invalid="Boolean(errors[key]) || undefined"
            :aria-describedby="`ms-${key}-hint`"
          />
        </template>
        <p v-if="p.description" :id="`ms-${key}-hint`" class="text-[13px] text-muted-foreground">{{ module ? modText(module.id, p.description) : p.description }}</p>
        <p v-if="errors[key]" class="text-[13px] font-medium text-destructive" aria-live="assertive">{{ errors[key] }}</p>
      </div>
    </form>
    <template #footer>
      <Button variant="outline" size="lg" @click="emit('close')">{{ t('common.cancel') }}</Button>
      <Button v-if="fields.length" type="submit" form="module-settings" size="lg" :disabled="save.isPending.value">{{ t('modules.form.save') }}</Button>
    </template>
  </ResponsiveDialog>
</template>
