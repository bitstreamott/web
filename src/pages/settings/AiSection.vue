<script setup lang="ts">
import { ShieldCheck } from '@lucide/vue'
import { useMutation, useQuery, useQueryClient } from '@tanstack/vue-query'
import { useForm } from 'vee-validate'
import { computed, watch } from 'vue'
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
import { zodForm } from '@/lib/zod-form'
import SkeletonForm from '@/components/common/skeletons/SkeletonForm.vue'

const { t } = useI18n()
const qc = useQueryClient()
const q = useQuery({ queryKey: ['ai-settings'], queryFn: settingsApi.ai, meta: { silent: true } })

const form = useForm({
  initialValues: { enabled: false, provider: 'anthropic', model: '', api_key: '', base_url: '' },
  validationSchema: zodForm(
    z.object({
      enabled: z.boolean(),
      provider: z.enum(['anthropic', 'openai']),
      model: z.string(),
      api_key: z.string(),
      base_url: z.string().refine((v) => v === '' || /^https?:\/\/\S+$/.test(v), 'ops.settings.v.url'),
    }),
  ),
})
const fill = (s: AiSettings) =>
  form.resetForm({
    values: { enabled: s.enabled ?? false, provider: s.provider ?? 'anthropic', model: s.model ?? '', api_key: '', base_url: s.base_url ?? '' },
  })
watch(() => q.data.value, (s) => s && fill(s), { immediate: true })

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
const submit = form.handleSubmit((v) => {
  if (keyRequired.value && !v.api_key) {
    form.setFieldError('api_key', 'ops.settings.ai.keyRequired')
    return
  }
  const body: AiSettings = { enabled: v.enabled, provider: v.provider, model: v.model, base_url: v.base_url || null }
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
        <FormInput name="model" :label="t('ops.settings.ai.model')" :placeholder="form.values.provider === 'openai' ? 'gpt-4.1' : 'claude-sonnet-4-5'" plain />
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
