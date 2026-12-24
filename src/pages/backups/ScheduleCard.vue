<script setup lang="ts">
import { useMutation, useQuery, useQueryClient } from '@tanstack/vue-query'
import { useForm } from 'vee-validate'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { toast } from 'vue-sonner'
import { z } from 'zod'
import { settingsApi } from '@/api/ops'
import QueryError from '@/components/common/QueryError.vue'
import FormInput from '@/components/form/FormInput.vue'
import FormSelect from '@/components/form/FormSelect.vue'
import FormSwitch from '@/components/form/FormSwitch.vue'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'
import { useServerForm } from '@/composables/useServerForm'
import { zodForm } from '@/lib/zod-form'

const { t } = useI18n()
const qc = useQueryClient()

// daily matches the server default (settings.DefaultBackups).
const PRESETS = { off: '', daily: '0 4 * * *', twice: '0 4,16 * * *', weekly: '0 4 * * 0' } as const
type Preset = keyof typeof PRESETS | 'custom'
const presetOf = (cron: string): Preset => (Object.entries(PRESETS).find(([, v]) => v === cron.trim())?.[0] as Preset) ?? 'custom'

const q = useQuery({ queryKey: ['ops', 'settings'], queryFn: settingsApi.all, meta: { silent: true } })

const schema = z
  .object({
    preset: z.enum(['off', 'daily', 'twice', 'weekly', 'custom']),
    cron: z.string().trim(),
    keep: z.coerce.number().int().min(1, 'validation.invalid').max(365, 'validation.invalid'),
    include_history: z.boolean(),
  })
  .refine((v) => v.preset !== 'custom' || v.cron.split(/\s+/).length === 5, { path: ['cron'], message: 'ops.backups.schedule.cronInvalid' })
const form = useForm({ validationSchema: zodForm(schema), initialValues: { preset: 'off' as Preset, cron: '', keep: 7, include_history: false } })
const preset = computed(() => form.values.preset)

useServerForm(
  () => q.data.value?.backups,
  () => form.meta.value.dirty,
  (b) => {
    const cron = b.schedule ?? ''
    form.resetForm({ values: { preset: presetOf(cron), cron, keep: b.keep ?? 7, include_history: b.include_history ?? false } })
  },
)

const save = useMutation({
  mutationFn: (v: z.output<typeof schema>) =>
    settingsApi.update('backups', { schedule: v.preset === 'custom' ? v.cron : PRESETS[v.preset], keep: v.keep, include_history: v.include_history }),
  onSuccess: () => {
    form.resetForm({ values: { ...form.values } })
    toast.success(t('ops.backups.schedule.saved'))
    void qc.invalidateQueries({ queryKey: ['ops', 'settings'] })
  },
})
const submit = form.handleSubmit((v) => save.mutate(v))
</script>

<template>
  <Card>
    <CardHeader>
      <CardTitle>{{ t('ops.backups.schedule.title') }}</CardTitle>
      <CardDescription>{{ t('ops.backups.schedule.description') }}</CardDescription>
    </CardHeader>
    <CardContent>
      <QueryError v-if="q.isError.value" :error="q.error.value" compact @retry="q.refetch()" />
      <div v-else-if="q.isPending.value" class="flex flex-col gap-3"><Skeleton v-for="i in 3" :key="i" class="h-10 w-full" /></div>
      <form v-else id="backup-schedule" class="grid gap-4 md:grid-cols-2" @submit.prevent="submit">
        <FormSelect
          name="preset"
          :label="t('ops.backups.schedule.when')"
          :options="(['off', 'daily', 'twice', 'weekly', 'custom'] as const).map((p) => ({ value: p, label: t(`ops.backups.schedule.presets.${p}`) }))"
        />
        <FormInput v-if="preset === 'custom'" name="cron" :label="t('ops.backups.schedule.cron')" :description="t('ops.backups.schedule.cronHint')" placeholder="0 4 * * *" plain />
        <template v-if="preset !== 'off'">
          <FormInput name="keep" type="number" inputmode="numeric" :label="t('ops.backups.schedule.keep')" :description="t('ops.backups.schedule.keepHint')" />
          <FormSwitch class="md:col-span-2" name="include_history" :label="t('ops.backups.includeHistory')" :description="t('ops.backups.includeHistoryHint')" />
        </template>
      </form>
    </CardContent>
    <CardFooter v-if="q.isSuccess.value" class="justify-end">
      <Button type="submit" form="backup-schedule" class="h-10 w-full sm:w-auto md:h-8" :disabled="save.isPending.value">{{ t('ops.backups.schedule.save') }}</Button>
    </CardFooter>
  </Card>
</template>
