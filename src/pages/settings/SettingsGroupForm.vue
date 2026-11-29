<script setup lang="ts">
import { useMutation, useQueryClient } from '@tanstack/vue-query'
import { useForm } from 'vee-validate'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { toast } from 'vue-sonner'
import { z } from 'zod'
import { settingsApi } from '@/api/ops'
import type { Settings, SettingsGroup } from '@/api/types'
import FormInput from '@/components/form/FormInput.vue'
import FormSelect from '@/components/form/FormSelect.vue'
import FormSwitch from '@/components/form/FormSwitch.vue'
import FormTextarea from '@/components/form/FormTextarea.vue'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from '@/components/ui/card'
import { msg, zodForm } from '@/lib/zod-form'
import { isCidr } from './cidr'

export interface SettingsField {
  key: string
  kind: 'text' | 'number' | 'switch' | 'select' | 'lines' | 'textarea'
  options?: { value: string; label: string; hint?: string }[]
  /** Hosts, URLs, tokens: no autocapitalize or spellcheck. */
  plain?: boolean
  inputmode?: 'url' | 'numeric'
  /** lines: every line must be an IP or CIDR. */
  cidr?: boolean
}

/**
 * One settings group (PATCH /settings/{group}) rendered from a field list.
 * Labels: ops.settings.f.<group>.<key>, optional hints: ops.settings.f.<group>.<key>Hint.
 * Saves only the fields that changed.
 */
const props = defineProps<{ group: SettingsGroup; title: string; description?: string; fields: SettingsField[]; values: Settings[SettingsGroup] }>()
const { t, te } = useI18n()
const qc = useQueryClient()

const raw = computed(() => props.values as Record<string, unknown>)
const toForm = (src: Record<string, unknown>) =>
  Object.fromEntries(
    props.fields.map((f) => {
      const v = src[f.key]
      return [f.key, f.kind === 'lines' ? ((v as string[] | undefined) ?? []).join('\n') : f.kind === 'number' ? (v == null ? '' : JSON.stringify(v)) : (v ?? (f.kind === 'switch' ? false : ''))]
    }),
  )

const schema = z.object(
  Object.fromEntries(
    props.fields.map((f) => {
      if (f.kind === 'switch') return [f.key, z.boolean()]
      if (f.kind === 'number') return [f.key, z.string().regex(/^\d+$/, 'ops.settings.v.wholeNumber')]
      if (f.kind === 'lines' && f.cidr)
        return [f.key, z.string().refine((s) => lines(s).every(isCidr), msg('ops.settings.v.cidr'))]
      return [f.key, z.string()]
    }),
  ),
)

const lines = (s: string) => s.split(/[\n,]/).map((x) => x.trim()).filter(Boolean)
const form = useForm({ initialValues: toForm(raw.value), validationSchema: zodForm(schema) })

function fromForm(v: Record<string, unknown>, f: SettingsField): unknown {
  const x = v[f.key]
  if (f.kind === 'lines') return lines(String(x))
  if (f.kind === 'number') return Number(x)
  return x
}

const save = useMutation({
  mutationFn: (body: Record<string, unknown>) => settingsApi.update(props.group, body as Partial<Settings[SettingsGroup]>),
  onSuccess: (res) => {
    qc.setQueryData<Settings>(['settings'], (old) => (old ? { ...old, [props.group]: res } : old))
    form.resetForm({ values: toForm(res) })
    toast.success(t('ops.common.saved'))
  },
})

const submit = form.handleSubmit((v) => {
  const changed: Record<string, unknown> = {}
  for (const f of props.fields) {
    const next = fromForm(v, f)
    if (JSON.stringify(next) !== JSON.stringify(raw.value[f.key] ?? (f.kind === 'lines' ? [] : undefined))) changed[f.key] = next
  }
  if (Object.keys(changed).length === 0) {
    toast.info(t('ops.settings.nothingChanged'))
    return
  }
  save.mutate(changed)
})

const label = (f: SettingsField) => t(`ops.settings.f.${props.group}.${f.key}`)
const hint = (f: SettingsField) => {
  const opt = f.options?.find((o) => o.value === form.values[f.key])
  if (opt?.hint) return opt.hint
  const k = `ops.settings.f.${props.group}.${f.key}Hint`
  return te(k) ? t(k) : undefined
}
</script>

<template>
  <Card>
    <form novalidate class="flex flex-col gap-4" @submit.prevent="submit">
      <CardHeader>
        <CardTitle>{{ title }}</CardTitle>
        <CardDescription v-if="description">{{ description }}</CardDescription>
      </CardHeader>
      <CardContent class="grid gap-5 sm:grid-cols-2">
        <template v-for="f in fields" :key="f.key">
          <FormSwitch v-if="f.kind === 'switch'" class="sm:col-span-2" :name="f.key" :label="label(f)" :description="hint(f)" />
          <FormSelect v-else-if="f.kind === 'select'" :name="f.key" :label="label(f)" :description="hint(f)" :options="f.options ?? []" />
          <FormTextarea
            v-else-if="f.kind === 'lines' || f.kind === 'textarea'"
            class="sm:col-span-2"
            :name="f.key"
            :label="label(f)"
            :description="hint(f)"
            :rows="3"
          />
          <FormInput
            v-else
            :name="f.key"
            :label="label(f)"
            :description="hint(f)"
            :plain="f.plain"
            :inputmode="f.kind === 'number' ? 'numeric' : f.inputmode"
          />
        </template>
      </CardContent>
      <CardFooter class="mt-1 justify-end">
        <Button type="submit" class="h-10 w-full sm:h-8 sm:w-auto" :disabled="save.isPending.value || !form.meta.value.dirty">
          {{ t('ops.common.saveChanges') }}
        </Button>
      </CardFooter>
    </form>
  </Card>
</template>
