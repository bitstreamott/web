<script setup lang="ts">
import { Ban, Plus, ShieldOff } from '@lucide/vue'
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/vue-query'
import { refDebounced } from '@vueuse/core'
import { useForm } from 'vee-validate'
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { toast } from 'vue-sonner'
import { z } from 'zod'
import { toastError } from '@/api/errors'
import { securityApi } from '@/api/ops'
import type { BlockedIp } from '@/api/types'
import DataTable from '@/components/common/DataTable.vue'
import type { Column } from '@/components/common/data-table'
import EmptyState from '@/components/common/EmptyState.vue'
import QueryError from '@/components/common/QueryError.vue'
import ResponsiveDialog from '@/components/common/ResponsiveDialog.vue'
import FormInput from '@/components/form/FormInput.vue'
import FormSelect from '@/components/form/FormSelect.vue'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { confirm } from '@/composables/useConfirm'
import { useFormat } from '@/composables/useFormat'
import { useListState } from '@/composables/useListState'
import { zodForm } from '@/lib/zod-form'
import ListFilter from './ListFilter.vue'
import { isIpOrCidr, ownIpIn } from './net'

const { t } = useI18n()
const fmt = useFormat()
const qc = useQueryClient()
const list = useListState({ filters: ['source'] })
const params = refDebounced(list.params, 250)

const q = useQuery({
  queryKey: ['ops', 'blocked-ips', params],
  queryFn: () => securityApi.ips(params.value),
  placeholderData: keepPreviousData,
  meta: { silent: true },
})
const rows = computed(() => q.data.value?.data ?? [])

const columns = computed<Column[]>(() => [
  { key: 'cidr', label: t('ops.security.ips.cidr'), sortable: true, mobile: 'title', hideable: false, class: 'font-mono text-[13px]' },
  { key: 'source', label: t('ops.security.ips.source'), mobile: 'badge' },
  { key: 'reason', label: t('ops.security.reason'), mobile: 'meta' },
  { key: 'expires_at', label: t('ops.security.ips.expires'), sortable: true, mobile: 'meta' },
  { key: 'created_at', label: t('ops.security.created'), sortable: true, mobile: 'meta' },
])

async function unblock(row: BlockedIp) {
  const ok = await confirm({
    title: t('ops.security.removeTitle', { name: row.cidr }),
    description: t('ops.security.removeBody'),
    confirmText: t('ops.security.remove'),
  })
  if (!ok) return
  try {
    await securityApi.removeIp(row.id)
    toast.success(t('ops.security.removed', { name: row.cidr }))
  } catch (e) {
    toastError(e)
  }
  void qc.invalidateQueries({ queryKey: ['ops', 'blocked-ips'] })
}

// Add dialog
const open = ref(false)
const DURATIONS = { h1: 3600, h24: 86400, d7: 7 * 86400, d30: 30 * 86400, permanent: 0 } as const
type DurationKey = keyof typeof DURATIONS
const schema = z.object({
  cidr: z.string().trim().refine(isIpOrCidr, 'ops.security.ips.invalid'),
  reason: z.string().trim().max(200).optional(),
  duration: z.enum(Object.keys(DURATIONS) as [DurationKey, ...DurationKey[]]),
})
const form = useForm({ validationSchema: zodForm(schema), initialValues: { cidr: '', reason: '', duration: 'permanent' as DurationKey } })
const add = useMutation({
  mutationFn: (v: z.output<typeof schema>) =>
    securityApi.addIp({
      cidr: v.cidr,
      reason: v.reason || undefined,
      expires_at: DURATIONS[v.duration] ? new Date(Date.now() + DURATIONS[v.duration] * 1000).toISOString() : null,
    }),
  onSuccess: (r) => {
    toast.success(t('ops.security.added', { name: r.cidr.replace(/\/(32|128)$/, '') }))
    open.value = false
    form.resetForm()
    void qc.invalidateQueries({ queryKey: ['ops', 'blocked-ips'] })
  },
})
const submit = form.handleSubmit(async (v) => {
  const mine = await ownIpIn(v.cidr)
  if (mine && !(await confirm({ title: t('ops.security.ownIpTitle'), description: t('ops.security.ownIpBody', { ip: mine }), confirmText: t('ops.security.ownIpConfirm'), destructive: true }))) return
  add.mutate(v)
})

/** Lets the login attempts tab open this dialog with an IP filled in. */
function openWith(ip = '') {
  form.resetForm({ values: { cidr: ip, reason: '', duration: 'permanent' } })
  open.value = true
}
defineExpose({ openWith })
</script>

<template>
  <div class="flex flex-col gap-3">
    <QueryError v-if="q.isError.value" :error="q.error.value" @retry="q.refetch()" />
    <DataTable
      v-else
      v-model:page="list.page.value"
      v-model:per-page="list.perPage.value"
      v-model:sort="list.sort.value"
      v-model:search="list.search.value"
      :columns="columns"
      :rows="rows"
      row-key="id"
      :total="q.data.value?.meta.total ?? 0"
      :loading="q.isFetching.value"
      :label="t('ops.security.tabs.ips')"
      storage-key="blocked-ips"
    >
      <template #toolbar>
        <ListFilter
          v-model="list.filters.source.value"
          :label="t('ops.security.ips.source')"
          :options="[
            { value: 'manual', label: t('ops.security.ips.sources.manual') },
            { value: 'auto', label: t('ops.security.ips.sources.auto') },
          ]"
        />
        <Button class="ml-auto h-10 md:h-8" @click="openWith()"><Plus /> {{ t('ops.security.ips.add') }}</Button>
      </template>
      <template #cell-source="{ row }">
        <Badge :variant="row.source === 'auto' ? 'secondary' : 'outline'" :title="row.source === 'auto' ? t('ops.security.ips.autoHint') : undefined">
          {{ t(`ops.security.ips.sources.${row.source}`) }}
        </Badge>
      </template>
      <template #cell-reason="{ row }">
        <span class="text-muted-foreground">{{ row.reason || '-' }}</span>
      </template>
      <template #cell-expires_at="{ row }">
        <time v-if="row.expires_at" :datetime="row.expires_at" :title="fmt.dateTime(row.expires_at)">{{ fmt.relative(row.expires_at) }}</time>
        <span v-else>{{ t('ops.security.ips.permanent') }}</span>
      </template>
      <template #cell-created_at="{ row }">
        <time :datetime="row.created_at" :title="fmt.dateTime(row.created_at)">{{ fmt.relative(row.created_at) }}</time>
      </template>
      <template #actions="{ row }">
        <Button variant="ghost" size="sm" :aria-label="t('ops.security.removeFor', { name: row.cidr })" @click="unblock(row)">
          <ShieldOff /> {{ t('ops.security.remove') }}
        </Button>
      </template>
      <template #empty>
        <EmptyState :icon="Ban" :title="t('ops.security.ips.emptyTitle')" :description="t('ops.security.ips.emptyBody')">
          <Button @click="openWith()"><Plus /> {{ t('ops.security.ips.add') }}</Button>
        </EmptyState>
      </template>
    </DataTable>

    <ResponsiveDialog v-model:open="open" :title="t('ops.security.ips.addTitle')" :description="t('ops.security.ips.addDescription')">
      <form id="add-ip" class="flex flex-col gap-4" @submit.prevent="submit">
        <FormInput name="cidr" :label="t('ops.security.ips.cidr')" placeholder="203.0.113.0/24" plain autofocus />
        <FormSelect
          name="duration"
          :label="t('ops.security.ips.duration')"
          :options="(Object.keys(DURATIONS) as DurationKey[]).map((k) => ({ value: k, label: t(`ops.security.ips.durations.${k}`) }))"
        />
        <FormInput name="reason" :label="t('ops.security.reason')" :placeholder="t('ops.security.reasonPlaceholder')" />
      </form>
      <template #footer>
        <Button variant="outline" size="lg" @click="open = false">{{ t('common.cancel') }}</Button>
        <Button type="submit" form="add-ip" size="lg" :disabled="add.isPending.value"><Ban /> {{ t('ops.security.ips.add') }}</Button>
      </template>
    </ResponsiveDialog>
  </div>
</template>
