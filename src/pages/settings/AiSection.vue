<script setup lang="ts">
import { ShieldCheck } from '@lucide/vue'
import { useMutation, useQuery, useQueryClient } from '@tanstack/vue-query'
import { useForm } from 'vee-validate'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { toast } from 'vue-sonner'
import { z } from 'zod'
import { settingsApi } from '@/api/ops'
import type { AiSettings } from '@/api/types'
import QueryError from '@/components/common/QueryError.vue'
import FormInput from '@/components/form/FormInput.vue'
import FormSelect from '@/components/form/FormSelect.vue'
import FormSwitch from '@/components/form/FormSwitch.vue'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from '@/components/ui/card'
import { useServerForm } from '@/composables/useServerForm'
import { zodForm } from '@/lib/zod-form'
import SkeletonForm from '@/components/common/skeletons/SkeletonForm.vue'

const { t } = useI18n()
const qc = useQueryClient()
const q = useQuery({ queryKey: ['ai-settings'], queryFn: settingsApi.ai, meta: { silent: true } })

const form = useForm({
  initialValues: { enabled: false, provider: 'anthropic', model: '', tools_model: '', api_key: '', base_url: '' },
  validationSchema: zodForm(
    z.object({
      enabled: z.boolean(),
      provider: z.enum(['anthropic', 'openai']),
      model: z.string(),
      tools_model: z.string(),
      api_key: z.string(),
      base_url: z.string().refine((v) => v === '' || /^https?:\/\/\S+$/.test(v), 'ops.settings.v.url'),
    }),
  ),
})
const fill = (s: AiSettings) =>
  form.resetForm({
    values: { enabled: s.enabled ?? false, provider: s.provider ?? 'anthropic', model: s.model ?? '', tools_model: s.tools_model ?? '', api_key: '', base_url: s.base_url ?? '' },
  })
useServerForm(() => q.data.value, () => form.meta.value.dirty, fill)

const save = useMutation({
  mutationFn: settingsApi.updateAi,
  onSuccess: (s) => {
    qc.setQueryData(['ai-settings'], s)
    fill(s)
    toast.success(t('ops.common.saved'))
  },
})
// The server refuses a provider or base URL change without the key: the old key must not go to a new host.
const keyRequired = computed(() => {
  const s = q.data.value
  if (!s?.api_key_set) return false
  return form.values.provider !== (s.provider ?? 'anthropic') || (form.values.base_url || '') !== (s.base_url ?? '')
})
// Suggested models per provider (Dec 2026), price in USD per 1M tokens in / out. First is the pick. Click fills the field.
const suggestions = computed(() =>
  form.values.provider === 'openai'
    ? [
        { id: 'gpt-6.2-sol', tag: 'balanced', price: '$2 / $10' },
        { id: 'gpt-6.1-terra', tag: 'lower', price: '$1 / $5' },
        { id: 'gpt-6-luna', tag: 'cheap', price: '$0.10 / $0.50' },
        { id: 'gpt-6.3-astra', tag: 'best', price: '$8 / $40' },
      ]
    : [
        { id: 'claude-sonnet-5-5', tag: 'balanced', price: '$2 / $10' },
        { id: 'claude-opus-5-5', tag: 'accurate', price: '$4 / $20' },
        { id: 'claude-haiku-5-5', tag: 'cheap', price: '$0.10 / $0.50' },
        { id: 'claude-fable-5-2', tag: 'best', price: '$8 / $40' },
      ],
)
const submit = form.handleSubmit((v) => {
  if (keyRequired.value && !v.api_key) {
    form.setFieldError('api_key', 'ops.settings.ai.keyRequired')
    return
  }
  const body: AiSettings = { enabled: v.enabled, provider: v.provider, model: v.model, tools_model: v.tools_model, base_url: v.base_url || null }
  if (v.api_key) body.api_key = v.api_key
  save.mutate(body)
})
</script>

<template>
  <QueryError v-if="q.error.value" :error="q.error.value" @retry="q.refetch()" />
  <SkeletonForm v-else-if="q.isPending.value" :fields="4" />
  <Card v-else>
    <form novalidate class="flex flex-col gap-4" @submit.prevent="submit">
      <CardHeader>
        <CardTitle>{{ t('ops.settings.ai.title') }}</CardTitle>
        <CardDescription>{{ t('ops.settings.ai.subtitle') }}</CardDescription>
      </CardHeader>
      <CardContent class="grid gap-5 sm:grid-cols-2">
        <FormSwitch class="sm:col-span-2" name="enabled" :label="t('ops.settings.ai.enabled')" :description="t('ops.settings.ai.enabledHint')" />
        <FormSelect
          name="provider"
          :label="t('ops.settings.ai.provider')"
          :options="[
            { value: 'anthropic', label: 'Anthropic' },
            { value: 'openai', label: 'OpenAI' },
          ]"
        />
        <div class="flex flex-col gap-2">
          <FormInput name="model" :label="t('ops.settings.ai.model')" :placeholder="suggestions[0]!.id" plain />
          <div class="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
            <span>{{ t('ops.settings.ai.suggested') }}</span>
            <span class="w-full">{{ t('ops.settings.ai.priceNote') }}</span>
            <Button
              v-for="m in suggestions"
              :key="m.id"
              type="button"
              size="sm"
              :variant="form.values.model === m.id ? 'secondary' : 'outline'"
              class="h-7 px-2 text-xs"
              :aria-pressed="form.values.model === m.id"
              @click="form.setFieldValue('model', m.id)"
            >
              <span class="font-mono">{{ m.id }}</span> · {{ t(`ops.settings.ai.modelTags.${m.tag}`) }} · <span class="tabular-nums">{{ m.price }}</span>
            </Button>
          </div>
        </div>
        <FormInput name="tools_model" :label="t('ops.settings.ai.toolsModel')" :description="t('ops.settings.ai.toolsModelHint')" placeholder="claude-haiku-5-5" plain />
        <FormInput
          name="api_key"
          type="password"
          autocomplete="off"
          :label="t('ops.settings.ai.apiKey')"
          :description="keyRequired ? t('ops.settings.ai.keyRequired') : q.data.value?.api_key_set ? t('ops.settings.ai.keySet', { hint: q.data.value.api_key_hint ?? '' }) : t('ops.settings.ai.keyMissing')"
          plain
        />
        <FormInput name="base_url" inputmode="url" :label="t('ops.settings.ai.baseUrl')" :description="t('ops.settings.ai.baseUrlHint')" plain />
        <div class="flex gap-3 rounded-lg border bg-muted/40 p-3 text-[13px] text-muted-foreground sm:col-span-2">
          <ShieldCheck class="mt-0.5 size-4 shrink-0 text-primary" aria-hidden="true" />
          <p>{{ t('ops.settings.ai.privacy') }}</p>
        </div>
      </CardContent>
      <CardFooter class="mt-1 justify-end">
        <Button type="submit" class="h-10 w-full sm:h-8 sm:w-auto" :disabled="save.isPending.value">{{ t('ops.common.saveChanges') }}</Button>
      </CardFooter>
    </form>
  </Card>
</template>
