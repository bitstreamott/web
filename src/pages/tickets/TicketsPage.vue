<script setup lang="ts">
import { LifeBuoy, Plus } from '@lucide/vue'
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/vue-query'
import { refDebounced } from '@vueuse/core'
import { useForm } from 'vee-validate'
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { RouterLink, useRoute, useRouter } from 'vue-router'
import { toast } from 'vue-sonner'
import { z } from 'zod'
import { ticketsApi } from '@/api/ops'
import DataTable from '@/components/common/DataTable.vue'
import type { Column } from '@/components/common/data-table'
import EmptyState from '@/components/common/EmptyState.vue'
import PageHeader from '@/components/common/PageHeader.vue'
import QueryError from '@/components/common/QueryError.vue'
import ResponsiveDialog from '@/components/common/ResponsiveDialog.vue'
import FormInput from '@/components/form/FormInput.vue'
import FormSelect from '@/components/form/FormSelect.vue'
import FormTextarea from '@/components/form/FormTextarea.vue'
import { Button } from '@/components/ui/button'
import { useFormat } from '@/composables/useFormat'
import { useListState } from '@/composables/useListState'
import { msg, zodForm } from '@/lib/zod-form'
import { useAuthStore } from '@/stores/auth'
import ListFilter from '../security/ListFilter.vue'
import TicketBadges from './TicketBadges.vue'

/** Admin inbox and reseller "my tickets". Same endpoint: the server scopes what each one sees. */
const { t } = useI18n()
const fmt = useFormat()
const qc = useQueryClient()
const router = useRouter()
const auth = useAuthStore()
const reseller = computed(() => auth.role === 'reseller')
// Panel staff own the queue: they answer tickets, only resellers open them.
const canOpen = computed(() => reseller.value && auth.can('tickets:write'))

const list = useListState({ filters: ['status'] })
const params = refDebounced(list.params, 250)
const q = useQuery({
  queryKey: ['ops', 'tickets', params],
  queryFn: () => ticketsApi.list(params.value),
  placeholderData: keepPreviousData,
  refetchInterval: 30_000,
  meta: { silent: true },
})
const rows = computed(() => q.data.value?.data ?? [])

const columns = computed<Column[]>(() => [
  { key: 'subject', label: t('ops.tickets.subject'), sortable: true, mobile: 'title', hideable: false, class: 'min-w-56' },
  { key: 'status', label: t('ops.tickets.status'), sortable: true, mobile: 'badge', hideable: false },
  ...(reseller.value ? [] : [{ key: 'user', label: t('ops.tickets.from'), mobile: 'meta' as const }]),
  { key: 'priority', label: t('ops.tickets.priority'), sortable: true, mobile: 'meta' },
  { key: 'updated_at', label: t('ops.tickets.updated'), sortable: true, mobile: 'meta' },
])

// New ticket
const open = ref(false)
const schema = z.object({
  subject: z.string().trim().min(3, msg('validation.minLength', { min: 3 })).max(200),
  priority: z.enum(['low', 'normal', 'high']),
  body: z.string().trim().min(5, msg('validation.minLength', { min: 5 })).max(20000),
})
const form = useForm({ validationSchema: zodForm(schema), initialValues: { subject: '', priority: 'normal' as const, body: '' } })
const create = useMutation({
  mutationFn: ticketsApi.create,
  onSuccess: (tk) => {
    toast.success(t('ops.tickets.created'))
    open.value = false
    form.resetForm()
    void qc.invalidateQueries({ queryKey: ['ops', 'tickets'] })
    void router.push({ name: 'ticket', params: { id: tk.id } })
  },
})
const submit = form.handleSubmit((v) => create.mutate(v))

// /tickets?new=credits (the out of credits banner): open the form already filled in.
const route = useRoute()
if (route.query.new === 'credits' && canOpen.value) {
  form.resetForm({ values: { subject: t('ops.tickets.creditsSubject'), priority: 'normal', body: t('ops.tickets.creditsBody', { name: auth.user?.username ?? '' }) } })
  open.value = true
  void router.replace({ query: { ...route.query, new: undefined } })
}
</script>

<template>
  <PageHeader
    :title="reseller ? t('ops.tickets.titleReseller') : t('ops.tickets.title')"
    :description="reseller ? t('ops.tickets.descriptionReseller') : t('ops.tickets.description')"
  >
    <template #actions>
      <Button v-if="canOpen" class="h-10 md:h-8" @click="open = true"><Plus /> {{ t('ops.tickets.new') }}</Button>
    </template>
  </PageHeader>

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
    :label="reseller ? t('ops.tickets.titleReseller') : t('ops.tickets.title')"
    storage-key="tickets"
  >
    <template #toolbar>
      <ListFilter
        v-model="list.filters.status.value"
        :label="t('ops.tickets.status')"
        :options="(['open', 'answered', 'closed'] as const).map((s) => ({ value: s, label: t(`ops.tickets.statuses.${s}`) }))"
      />
    </template>
    <template #cell-subject="{ row }">
      <RouterLink :to="{ name: 'ticket', params: { id: row.id } }" class="flex items-center gap-2 rounded hover:underline">
        <span :class="['truncate', row.unread > 0 && 'font-semibold']">{{ row.subject }}</span>
        <span v-if="row.unread > 0" class="shrink-0 rounded-full bg-primary px-1.5 text-[11px] font-medium text-primary-foreground tabular">
          {{ t('ops.tickets.unread', { count: row.unread }, row.unread) }}
        </span>
      </RouterLink>
    </template>
    <template #cell-status="{ row }"><TicketBadges :status="row.status" /></template>
    <template #cell-priority="{ row }"><TicketBadges :priority="row.priority" /></template>
    <template #cell-user="{ row }">{{ row.user.username }}</template>
    <template #cell-updated_at="{ row }">
      <time :datetime="row.updated_at" :title="fmt.dateTime(row.updated_at)">{{ fmt.relative(row.updated_at) }}</time>
    </template>
    <template #empty>
      <span v-if="list.filters.status.value || list.search.value">{{ t('ops.tickets.emptyFiltered') }}</span>
      <EmptyState
        v-else
        :icon="LifeBuoy"
        :title="t('ops.tickets.emptyTitle')"
        :description="reseller ? t('ops.tickets.emptyBodyReseller') : t('ops.tickets.emptyBody')"
      >
        <Button v-if="canOpen" @click="open = true"><Plus /> {{ t('ops.tickets.new') }}</Button>
      </EmptyState>
    </template>
  </DataTable>

  <ResponsiveDialog v-model:open="open" :title="t('ops.tickets.newTitle')" :description="t('ops.tickets.newDescription')" class="sm:max-w-lg">
    <form id="new-ticket" class="flex flex-col gap-4" @submit.prevent="submit">
      <FormInput name="subject" :label="t('ops.tickets.subject')" :placeholder="t('ops.tickets.subjectPlaceholder')" autofocus />
      <FormSelect
        name="priority"
        :label="t('ops.tickets.priority')"
        :options="(['low', 'normal', 'high'] as const).map((p) => ({ value: p, label: t(`ops.tickets.priorities.${p}`) }))"
      />
      <FormTextarea name="body" :label="t('ops.tickets.body')" :placeholder="t('ops.tickets.bodyPlaceholder')" :rows="5" />
    </form>
    <template #footer>
      <Button variant="outline" size="lg" @click="open = false">{{ t('common.cancel') }}</Button>
      <Button type="submit" form="new-ticket" size="lg" :disabled="create.isPending.value">{{ t('ops.tickets.send') }}</Button>
    </template>
  </ResponsiveDialog>
</template>
