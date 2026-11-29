<script setup lang="ts">
import { Globe, Plus, X } from '@lucide/vue'
import { useMutation, useQuery, useQueryClient } from '@tanstack/vue-query'
import { useForm } from 'vee-validate'
import { computed, useId } from 'vue'
import { useI18n } from 'vue-i18n'
import { toast } from 'vue-sonner'
import { z } from 'zod'
import { toastError } from '@/api/errors'
import { securityApi } from '@/api/ops'
import CountryFlag from '@/components/common/CountryFlag.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import QueryError from '@/components/common/QueryError.vue'
import FormField from '@/components/form/FormField.vue'
import FormInput from '@/components/form/FormInput.vue'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'
import { confirm } from '@/composables/useConfirm'
import { useFormat } from '@/composables/useFormat'
import { zodForm } from '@/lib/zod-form'
import { COUNTRY_CODES } from './net'

const { t } = useI18n()
const fmt = useFormat()
const qc = useQueryClient()
const listId = useId()
const key = ['ops', 'blocked-countries']

const q = useQuery({ queryKey: key, queryFn: securityApi.countries, meta: { silent: true } })
const blocked = computed(() => q.data.value ?? [])

const options = computed(() =>
  COUNTRY_CODES.map((code) => ({ code, label: `${fmt.country(code)} (${code})` })).sort((a, b) => a.label.localeCompare(b.label)),
)
/** "Brasil (BR)", "br" or "Brasil" -> "BR". */
function toCode(v: string): string | undefined {
  const s = v.trim()
  const m = /\(([A-Za-z]{2})\)$/.exec(s) ?? /^([A-Za-z]{2})$/.exec(s)
  const code = m?.[1]?.toUpperCase() ?? options.value.find((o) => fmt.country(o.code).toLowerCase() === s.toLowerCase())?.code
  return code && COUNTRY_CODES.includes(code) ? code : undefined
}

const schema = z.object({
  country: z
    .string()
    .refine((v) => Boolean(toCode(v)), 'ops.security.countries.invalid')
    .refine((v) => !blocked.value.some((b) => b.country_code === toCode(v)), 'ops.security.countries.already'),
  reason: z.string().trim().max(200).optional(),
})
const form = useForm({ validationSchema: zodForm(schema), initialValues: { country: '', reason: '' } })
const add = useMutation({
  mutationFn: (v: z.output<typeof schema>) => {
    const code = toCode(v.country) as string
    return securityApi.setCountries([...blocked.value, { country_code: code, reason: v.reason || undefined }]).then(() => code)
  },
  onSuccess: (code) => {
    toast.success(t('ops.security.added', { name: fmt.country(code) }))
    form.resetForm()
    void qc.invalidateQueries({ queryKey: key })
  },
})
const submit = form.handleSubmit((v) => add.mutate(v))

async function remove(code: string) {
  const name = fmt.country(code)
  if (!(await confirm({ title: t('ops.security.removeTitle', { name }), description: t('ops.security.removeBody'), confirmText: t('ops.security.remove') })))
    return
  try {
    await securityApi.removeCountry(code)
    toast.success(t('ops.security.removed', { name }))
  } catch (e) {
    toastError(e)
  }
  void qc.invalidateQueries({ queryKey: key })
}
</script>

<template>
  <Card>
    <CardHeader>
      <CardTitle>{{ t('ops.security.countries.title') }}</CardTitle>
      <CardDescription>{{ t('ops.security.countries.description') }}</CardDescription>
    </CardHeader>
    <CardContent class="flex flex-col gap-4">
      <form class="grid gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end" @submit.prevent="submit">
        <FormField v-slot="{ id, value, invalid, describedBy, onChange, onBlur }" name="country" :label="t('ops.security.countries.country')">
          <input
            :id="id"
            :value="value ?? ''"
            :list="listId"
            autocomplete="off"
            :placeholder="t('ops.security.countries.countryPlaceholder')"
            :aria-invalid="invalid || undefined"
            :aria-describedby="describedBy"
            class="h-11 w-full rounded-lg border border-input bg-card px-3 text-base outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 aria-invalid:border-destructive md:h-9 md:text-sm dark:bg-input/30"
            @input="onChange(($event.target as HTMLInputElement).value)"
            @blur="onBlur"
          />
          <datalist :id="listId">
            <option v-for="o in options" :key="o.code" :value="o.label" />
          </datalist>
        </FormField>
        <FormInput name="reason" :label="t('ops.security.reason')" :placeholder="t('ops.security.reasonPlaceholder')" />
        <Button type="submit" class="h-11 md:h-9" :disabled="add.isPending.value"><Plus /> {{ t('ops.security.countries.add') }}</Button>
      </form>

      <QueryError v-if="q.isError.value" :error="q.error.value" compact @retry="q.refetch()" />
      <div v-else-if="q.isPending.value" class="flex gap-2"><Skeleton v-for="i in 3" :key="i" class="h-8 w-32 rounded-full" /></div>
      <EmptyState v-else-if="blocked.length === 0" :icon="Globe" :title="t('ops.security.countries.emptyTitle')" :description="t('ops.security.countries.emptyBody')" />
      <ul v-else class="flex flex-wrap gap-2" :aria-label="t('ops.security.countries.title')">
        <li v-for="c in blocked" :key="c.country_code" class="flex items-center gap-2 rounded-full border bg-card py-1 pr-1 pl-3 text-sm">
          <CountryFlag :code="c.country_code" decorative />
          <span class="font-medium">{{ fmt.country(c.country_code) }}</span>
          <span v-if="c.reason" class="max-w-40 truncate text-muted-foreground">{{ c.reason }}</span>
          <Button variant="ghost" size="icon-sm" class="size-8 rounded-full" :aria-label="t('ops.security.removeFor', { name: fmt.country(c.country_code) })" @click="remove(c.country_code)">
            <X />
          </Button>
        </li>
      </ul>
    </CardContent>
  </Card>
</template>
