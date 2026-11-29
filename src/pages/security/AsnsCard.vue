<script setup lang="ts">
import { Network, Plus, X } from '@lucide/vue'
import { useMutation, useQuery, useQueryClient } from '@tanstack/vue-query'
import { useForm } from 'vee-validate'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { toast } from 'vue-sonner'
import { z } from 'zod'
import { toastError } from '@/api/errors'
import { securityApi } from '@/api/ops'
import type { BlockedAsn } from '@/api/types'
import EmptyState from '@/components/common/EmptyState.vue'
import QueryError from '@/components/common/QueryError.vue'
import FormInput from '@/components/form/FormInput.vue'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'
import { confirm } from '@/composables/useConfirm'
import { zodForm } from '@/lib/zod-form'

const { t } = useI18n()
const qc = useQueryClient()
const key = ['ops', 'blocked-asns']

const q = useQuery({ queryKey: key, queryFn: securityApi.asns, meta: { silent: true } })
const rows = computed(() => q.data.value ?? [])
const label = (a: BlockedAsn) => `AS${a.asn}${a.name ? ` ${a.name}` : ''}`

const schema = z.object({
  asn: z.string().trim().regex(/^(AS)?\d{1,10}$/i, 'ops.security.asns.invalid').refine((v) => {
    const n = Number(v.replace(/^AS/i, ''))
    return n >= 1 && n <= 4294967295
  }, 'ops.security.asns.invalid'),
  reason: z.string().trim().max(200).optional(),
})
const form = useForm({ validationSchema: zodForm(schema), initialValues: { asn: '', reason: '' } })
const add = useMutation({
  mutationFn: (v: z.output<typeof schema>) => securityApi.addAsn({ asn: Number(v.asn.replace(/^AS/i, '')), reason: v.reason || undefined }),
  onSuccess: (r) => {
    toast.success(t('ops.security.added', { name: label(r) }))
    form.resetForm()
    void qc.invalidateQueries({ queryKey: key })
  },
})
const submit = form.handleSubmit((v) => add.mutate(v))

async function remove(a: BlockedAsn) {
  const name = label(a)
  if (!(await confirm({ title: t('ops.security.removeTitle', { name }), description: t('ops.security.removeBody'), confirmText: t('ops.security.remove') })))
    return
  try {
    await securityApi.removeAsn(a.asn)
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
      <CardTitle>{{ t('ops.security.asns.title') }}</CardTitle>
      <CardDescription>{{ t('ops.security.asns.description') }}</CardDescription>
    </CardHeader>
    <CardContent class="flex flex-col gap-4">
      <form class="grid gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-start" @submit.prevent="submit">
        <FormInput name="asn" :label="t('ops.security.asns.asn')" :description="t('ops.security.asns.asnHint')" inputmode="numeric" placeholder="16509" plain />
        <FormInput name="reason" :label="t('ops.security.reason')" :placeholder="t('ops.security.reasonPlaceholder')" />
        <Button type="submit" class="h-11 sm:mt-6.5 md:h-9" :disabled="add.isPending.value"><Plus /> {{ t('ops.security.asns.add') }}</Button>
      </form>

      <QueryError v-if="q.isError.value" :error="q.error.value" compact @retry="q.refetch()" />
      <div v-else-if="q.isPending.value" class="flex flex-col gap-2"><Skeleton v-for="i in 2" :key="i" class="h-10 w-full" /></div>
      <EmptyState v-else-if="rows.length === 0" :icon="Network" :title="t('ops.security.asns.emptyTitle')" :description="t('ops.security.asns.emptyBody')" />
      <ul v-else class="flex flex-col divide-y rounded-lg border" :aria-label="t('ops.security.asns.title')">
        <li v-for="a in rows" :key="a.asn" class="flex items-center gap-3 px-3 py-2">
          <span class="font-mono text-[13px] tabular">AS{{ a.asn }}</span>
          <span class="min-w-0 flex-1 truncate text-sm">
            {{ a.name || '' }}<span v-if="a.reason" class="text-muted-foreground"> · {{ a.reason }}</span>
          </span>
          <Button variant="ghost" size="icon-sm" class="size-9" :aria-label="t('ops.security.removeFor', { name: label(a) })" @click="remove(a)"><X /></Button>
        </li>
      </ul>
    </CardContent>
  </Card>
</template>
