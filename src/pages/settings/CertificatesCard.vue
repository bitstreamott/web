<script setup lang="ts">
import { LockKeyhole, Plus, RotateCw, Trash2 } from '@lucide/vue'
import { useMutation, useQuery, useQueryClient } from '@tanstack/vue-query'
import { useForm } from 'vee-validate'
import { ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { toast } from 'vue-sonner'
import { z } from 'zod'
import { settingsApi } from '@/api/ops'
import type { Certificate } from '@/api/types'
import EmptyState from '@/components/common/EmptyState.vue'
import QueryError from '@/components/common/QueryError.vue'
import ResponsiveDialog from '@/components/common/ResponsiveDialog.vue'
import FormInput from '@/components/form/FormInput.vue'
import FormSelect from '@/components/form/FormSelect.vue'
import { Button } from '@/components/ui/button'
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'
import { confirm } from '@/composables/useConfirm'
import { useFormat } from '@/composables/useFormat'
import { zodForm } from '@/lib/zod-form'

const { t } = useI18n()
const fmt = useFormat()
const qc = useQueryClient()
const certs = useQuery({ queryKey: ['certificates'], queryFn: settingsApi.certificates, meta: { silent: true } })
const refresh = () => qc.invalidateQueries({ queryKey: ['certificates'] })

const tone: Record<NonNullable<Certificate['status']>, string> = {
  valid: 'bg-success/12 text-success ring-success/25',
  pending: 'bg-info/12 text-info ring-info/25',
  issuing: 'bg-info/12 text-info ring-info/25',
  expiring: 'bg-warning/15 text-warning-foreground ring-warning/30 dark:text-warning',
  failed: 'bg-destructive/10 text-destructive ring-destructive/25',
}

const open = ref(false)
const form = useForm({
  initialValues: { domain: '', challenge: 'http-01' as 'http-01' | 'dns-01' },
  validationSchema: zodForm(
    z.object({
      domain: z.string().trim().regex(/^(?=.{1,253}$)([a-z0-9-]+\.)+[a-z]{2,}$/i, 'ops.settings.v.domain'),
      challenge: z.enum(['http-01', 'dns-01']),
    }),
  ),
})
const issue = useMutation({
  mutationFn: settingsApi.issueCertificate,
  onSuccess: (c) => {
    open.value = false
    form.resetForm()
    void refresh()
    toast.success(t('ops.settings.cert.issuing', { domain: c.domain }))
  },
})
const submit = form.handleSubmit((v) => issue.mutate({ domain: v.domain.trim().toLowerCase(), challenge: v.challenge }))

const renew = useMutation({
  mutationFn: (c: Certificate) => settingsApi.renewCertificate(c.id ?? 0),
  onSuccess: (c) => {
    void refresh()
    toast.success(t('ops.settings.cert.renewing', { domain: c.domain }))
  },
})
const remove = useMutation({
  mutationFn: (c: Certificate) => settingsApi.removeCertificate(c.id ?? 0),
  onSuccess: (_r, c) => {
    void refresh()
    toast.success(t('ops.settings.cert.deleted', { domain: c.domain }))
  },
})
async function askRemove(c: Certificate) {
  const ok = await confirm({
    title: t('ops.settings.cert.deleteTitle', { domain: c.domain }),
    description: t('ops.settings.cert.deleteBody'),
    confirmText: t('ops.settings.cert.delete'),
    destructive: true,
  })
  if (ok) remove.mutate(c)
}
</script>

<template>
  <Card>
    <CardHeader>
      <CardTitle class="flex items-center gap-2"><LockKeyhole class="size-4 text-muted-foreground" aria-hidden="true" /> {{ t('ops.settings.cert.title') }}</CardTitle>
      <CardDescription>{{ t('ops.settings.cert.subtitle') }}</CardDescription>
      <CardAction>
        <Button class="h-10 sm:h-8" @click="open = true"><Plus /> {{ t('ops.settings.cert.issue') }}</Button>
      </CardAction>
    </CardHeader>
    <CardContent>
      <QueryError v-if="certs.error.value" :error="certs.error.value" @retry="certs.refetch()" />
      <div v-else-if="certs.isPending.value" class="flex flex-col gap-2"><Skeleton v-for="i in 2" :key="i" class="h-14 rounded-lg" /></div>
      <EmptyState v-else-if="!certs.data.value?.length" :icon="LockKeyhole" :title="t('ops.settings.cert.emptyTitle')" :description="t('ops.settings.cert.emptyBody')">
        <Button @click="open = true"><Plus /> {{ t('ops.settings.cert.issue') }}</Button>
      </EmptyState>
      <ul v-else class="flex flex-col divide-y rounded-lg border">
        <li v-for="c in certs.data.value" :key="c.id" class="flex flex-wrap items-center gap-3 px-3 py-3">
          <div class="min-w-0 flex-1">
            <p class="truncate font-medium">{{ c.domain }}</p>
            <p class="text-xs text-muted-foreground">
              {{ c.challenge }}
              <template v-if="c.expires_at"> · {{ t('ops.settings.cert.expires', { when: fmt.relative(c.expires_at) }) }}</template>
            </p>
            <p v-if="c.last_error" class="mt-1 text-xs text-destructive">{{ c.last_error }}</p>
          </div>
          <span v-if="c.status" :class="['rounded-full px-2 py-0.5 text-xs font-medium ring-1 ring-inset', tone[c.status]]">
            {{ t(`ops.settings.cert.status.${c.status}`) }}
          </span>
          <div class="flex gap-1">
            <Button variant="outline" size="icon" class="size-10 md:size-8" :aria-label="t('ops.settings.cert.renewFor', { domain: c.domain })" :disabled="renew.isPending.value" @click="renew.mutate(c)">
              <RotateCw />
            </Button>
            <Button variant="ghost" size="icon" class="size-10 text-destructive md:size-8" :aria-label="t('ops.settings.cert.deleteFor', { domain: c.domain })" @click="askRemove(c)">
              <Trash2 />
            </Button>
          </div>
        </li>
      </ul>
    </CardContent>
  </Card>

  <ResponsiveDialog v-model:open="open" :title="t('ops.settings.cert.issueTitle')" :description="t('ops.settings.cert.issueBody')">
    <form id="cert-form" novalidate class="flex flex-col gap-4 pb-2" @submit.prevent="submit">
      <FormInput name="domain" :label="t('ops.settings.cert.domain')" placeholder="tv.example.com" inputmode="url" plain />
      <FormSelect
        name="challenge"
        :label="t('ops.settings.cert.challenge')"
        :description="form.values.challenge === 'dns-01' ? t('ops.settings.cert.dnsHint') : t('ops.settings.cert.httpHint')"
        :options="[
          { value: 'http-01', label: 'HTTP (http-01)' },
          { value: 'dns-01', label: 'DNS (dns-01)' },
        ]"
      />
    </form>
    <template #footer>
      <Button variant="outline" size="lg" @click="open = false">{{ t('common.cancel') }}</Button>
      <Button type="submit" form="cert-form" size="lg" :disabled="issue.isPending.value">{{ t('ops.settings.cert.issue') }}</Button>
    </template>
  </ResponsiveDialog>
</template>
