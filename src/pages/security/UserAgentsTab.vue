<script setup lang="ts">
import { Bot, Plus, ShieldOff } from '@lucide/vue'
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/vue-query'
import { refDebounced } from '@vueuse/core'
import { useForm } from 'vee-validate'
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { toast } from 'vue-sonner'
import { z } from 'zod'
import { toastError } from '@/api/errors'
import { securityApi } from '@/api/ops'
import type { BlockedUserAgent } from '@/api/types'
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
import { msg, zodForm } from '@/lib/zod-form'

const { t } = useI18n()
const fmt = useFormat()
const qc = useQueryClient()
const list = useListState()
const params = refDebounced(list.params, 250)
const key = ['ops', 'blocked-uas']

const q = useQuery({
  queryKey: [...key, params],
  queryFn: () => securityApi.userAgents(params.value),
  placeholderData: keepPreviousData,
  meta: { silent: true },
})
const rows = computed(() => q.data.value?.data ?? [])

const columns = computed<Column[]>(() => [
  { key: 'pattern', label: t('ops.security.userAgents.pattern'), sortable: true, mobile: 'title', hideable: false, class: 'font-mono text-[13px]' },
  { key: 'match', label: t('ops.security.userAgents.match'), mobile: 'badge' },
  { key: 'reason', label: t('ops.security.reason'), mobile: 'meta' },
  { key: 'created_at', label: t('ops.security.created'), sortable: true, mobile: 'meta' },
])

async function remove(row: BlockedUserAgent) {
  const ok = await confirm({
    title: t('ops.security.removeTitle', { name: row.pattern }),
    description: t('ops.security.removeBody'),
    confirmText: t('ops.security.remove'),
  })
  if (!ok) return
  try {
    await securityApi.removeUserAgent(row.id)
    toast.success(t('ops.security.removed', { name: row.pattern }))
  } catch (e) {
    toastError(e)
  }
  void qc.invalidateQueries({ queryKey: key })
}

const open = ref(false)
const schema = z.object({
  pattern: z.string().trim().min(2, msg('validation.minLength', { min: 2 })).max(300),
  match: z.enum(['contains', 'exact']),
  reason: z.string().trim().max(200).optional(),
})
const form = useForm({ validationSchema: zodForm(schema), initialValues: { pattern: '', match: 'contains' as const, reason: '' } })
const add = useMutation({
  mutationFn: (v: z.output<typeof schema>) => securityApi.addUserAgent({ ...v, reason: v.reason || undefined }),
  onSuccess: (r) => {
    toast.success(t('ops.security.added', { name: r.pattern }))
    open.value = false
    form.resetForm()
    void qc.invalidateQueries({ queryKey: key })
  },
})
const submit = form.handleSubmit((v) => add.mutate(v))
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
      :label="t('ops.security.tabs.userAgents')"
      storage-key="blocked-uas"
    >
      <template #toolbar>
        <Button class="ml-auto h-10 md:h-8" @click="open = true"><Plus /> {{ t('ops.security.userAgents.add') }}</Button>
      </template>
      <template #cell-match="{ row }">
        <Badge variant="outline">{{ t(`ops.security.userAgents.matches.${row.match ?? 'contains'}`) }}</Badge>
      </template>
      <template #cell-reason="{ row }">
        <span class="text-muted-foreground">{{ row.reason || '-' }}</span>
      </template>
      <template #cell-created_at="{ row }">
        <time :datetime="row.created_at" :title="fmt.dateTime(row.created_at)">{{ fmt.relative(row.created_at) }}</time>
      </template>
      <template #actions="{ row }">
        <Button variant="ghost" size="sm" :aria-label="t('ops.security.removeFor', { name: row.pattern })" @click="remove(row)">
          <ShieldOff /> {{ t('ops.security.remove') }}
        </Button>
      </template>
      <template #empty>
        <EmptyState :icon="Bot" :title="t('ops.security.userAgents.emptyTitle')" :description="t('ops.security.userAgents.emptyBody')">
          <Button @click="open = true"><Plus /> {{ t('ops.security.userAgents.add') }}</Button>
        </EmptyState>
      </template>
    </DataTable>

    <ResponsiveDialog v-model:open="open" :title="t('ops.security.userAgents.addTitle')" :description="t('ops.security.userAgents.addDescription')">
      <form id="add-ua" class="flex flex-col gap-4" @submit.prevent="submit">
        <FormInput name="pattern" :label="t('ops.security.userAgents.pattern')" :placeholder="t('ops.security.userAgents.patternPlaceholder')" plain autofocus />
        <FormSelect
          name="match"
          :label="t('ops.security.userAgents.match')"
          :options="[
            { value: 'contains', label: t('ops.security.userAgents.matches.contains') },
            { value: 'exact', label: t('ops.security.userAgents.matches.exact') },
          ]"
        />
        <FormInput name="reason" :label="t('ops.security.reason')" :placeholder="t('ops.security.reasonPlaceholder')" />
      </form>
      <template #footer>
        <Button variant="outline" size="lg" @click="open = false">{{ t('common.cancel') }}</Button>
        <Button type="submit" form="add-ua" size="lg" :disabled="add.isPending.value"><Plus /> {{ t('ops.security.userAgents.add') }}</Button>
      </template>
    </ResponsiveDialog>
  </div>
</template>
