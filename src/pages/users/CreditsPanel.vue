<script setup lang="ts">
import { Coins, Minus, Plus } from '@lucide/vue'
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/vue-query'
import { useForm } from 'vee-validate'
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { RouterLink } from 'vue-router'
import { toast } from 'vue-sonner'
import { z } from 'zod'
import { usersApi } from '@/api/ops'
import type { CreditEntry } from '@/api/types'
import DataTable from '@/components/common/DataTable.vue'
import type { Column } from '@/components/common/data-table'
import QueryError from '@/components/common/QueryError.vue'
import FormInput from '@/components/form/FormInput.vue'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { useFormat } from '@/composables/useFormat'
import { zodForm } from '@/lib/zod-form'
import { useAuthStore } from '@/stores/auth'

/** Balance, add/remove form and the ledger of one user. Used by the user detail and the credits page. */
const props = defineProps<{ userId: number; username: string; credits: number; canAdjust: boolean }>()
const { t } = useI18n()
const fmt = useFormat()
const qc = useQueryClient()
const auth = useAuthStore()
const isReseller = computed(() => auth.role === 'reseller')
const own = computed(() => auth.user?.id === props.userId)

// --- adjust ---
const direction = ref<'add' | 'remove'>('add')
const schema = z.object({
  amount: z.coerce.number('validation.required').int('validation.invalid').min(1, 'validation.required'),
  note: z.string().optional(),
})
const { handleSubmit, values, resetForm, setFieldError, isSubmitting } = useForm({
  validationSchema: zodForm(schema),
  initialValues: { amount: '' as unknown as number, note: '' },
})
const amount = computed(() => Math.max(0, Math.trunc(Number(values.amount) || 0)))
const signed = computed(() => (direction.value === 'add' ? amount.value : -amount.value))
const myCredits = computed(() => auth.user?.credits ?? 0)

const adjust = useMutation({
  mutationFn: (v: { amount: number; note?: string }) => usersApi.adjustCredits(props.userId, v),
  onSuccess: (r, v) => {
    const n = Math.abs(v.amount)
    toast.success(t(v.amount > 0 ? 'ops.credits.adjust.added' : 'ops.credits.adjust.removed', { count: fmt.number(n), name: props.username }, n))
    if (r.actor_credits != null && auth.user) auth.user.credits = r.actor_credits
    resetForm()
    void qc.invalidateQueries({ queryKey: ['ops', 'users'] })
    void qc.invalidateQueries({ queryKey: ['ops', 'ledger', props.userId] })
    void qc.invalidateQueries({ queryKey: ['ops', 'user', props.userId] })
  },
})
const submit = handleSubmit((v) => {
  if (direction.value === 'remove' && v.amount > props.credits) {
    setFieldError('amount', `ops.credits.adjust.tooMuch|${JSON.stringify({ count: props.credits })}`)
    return
  }
  if (isReseller.value && direction.value === 'add' && v.amount > myCredits.value) {
    setFieldError('amount', `ops.credits.adjust.notEnough|${JSON.stringify({ count: myCredits.value })}`)
    return
  }
  return adjust.mutateAsync({ amount: signed.value, note: v.note || undefined })
})

// --- ledger ---
const page = ref(1)
const perPage = ref(25)
const ledger = useQuery({
  queryKey: computed(() => ['ops', 'ledger', props.userId, page.value, perPage.value]),
  queryFn: () => usersApi.ledger(props.userId, { page: page.value, per_page: perPage.value }),
  placeholderData: keepPreviousData,
  meta: { silent: true },
})
const columns = computed<Column[]>(() => [
  { key: 'created_at', label: t('ops.credits.ledger.when'), hideable: false, mobile: 'title' },
  { key: 'delta', label: t('ops.credits.ledger.change'), align: 'right', mobile: 'badge' },
  { key: 'reason', label: t('ops.credits.ledger.reason') },
  { key: 'balance_after', label: t('ops.credits.ledger.after'), align: 'right' },
  { key: 'actor', label: t('ops.credits.ledger.by') },
  { key: 'note', label: t('ops.credits.ledger.note') },
  { key: 'line_id', label: t('ops.credits.ledger.line'), defaultHidden: false },
])
const deltaText = (e: CreditEntry) => (e.delta > 0 ? `+${fmt.number(e.delta)}` : fmt.number(e.delta))
</script>

<template>
  <div class="grid gap-4 lg:grid-cols-[minmax(0,20rem)_minmax(0,1fr)]">
    <div class="flex flex-col gap-4">
      <Card>
        <CardHeader>
          <CardDescription>{{ own ? t('ops.credits.yourBalance') : t('ops.credits.balanceOf', { name: username }) }}</CardDescription>
          <CardTitle class="flex items-baseline gap-2 text-4xl font-semibold tracking-[-0.03em] tabular">
            <Coins class="size-6 self-center text-muted-foreground" aria-hidden="true" />
            {{ fmt.number(credits) }}
          </CardTitle>
        </CardHeader>
      </Card>

      <Card v-if="canAdjust">
        <CardHeader>
          <CardTitle>{{ isReseller ? t('ops.credits.adjust.titleReseller') : t('ops.credits.adjust.title') }}</CardTitle>
          <CardDescription v-if="isReseller">{{ t('ops.credits.adjust.hintReseller') }}</CardDescription>
        </CardHeader>
        <CardContent>
          <form class="flex flex-col gap-4" @submit.prevent="submit">
            <div class="grid grid-cols-2 rounded-lg border bg-muted/40 p-1" role="radiogroup" :aria-label="t('ops.credits.adjust.title')">
              <button
                v-for="d in (['add', 'remove'] as const)"
                :key="d"
                type="button"
                role="radio"
                :aria-checked="direction === d"
                :class="[
                  'inline-flex h-10 items-center justify-center gap-1.5 rounded-md text-sm font-medium transition-colors md:h-8',
                  direction === d ? 'bg-card text-foreground shadow-sm ring-1 ring-border' : 'text-muted-foreground hover:text-foreground',
                ]"
                @click="direction = d"
              >
                <Plus v-if="d === 'add'" class="size-4" aria-hidden="true" /><Minus v-else class="size-4" aria-hidden="true" />
                {{ t(`ops.credits.adjust.${d}`) }}
              </button>
            </div>
            <FormInput name="amount" type="number" inputmode="numeric" :label="t('ops.credits.adjust.amount')" />
            <FormInput name="note" :label="t('ops.credits.adjust.note')" :placeholder="t('ops.credits.adjust.notePlaceholder')" :description="t('ops.credits.adjust.noteHint')" />
            <div class="space-y-0.5 text-sm text-muted-foreground tabular" aria-live="polite">
              <p>{{ t('ops.credits.adjust.after', { value: fmt.number(credits + signed) }) }}</p>
              <p v-if="isReseller && !own">{{ t('ops.credits.adjust.yoursAfter', { value: fmt.number(myCredits - signed) }) }}</p>
            </div>
            <Button type="submit" size="lg" class="h-11 md:h-9" :disabled="isSubmitting || amount === 0" :variant="direction === 'remove' ? 'destructive' : 'default'">
              {{ t(direction === 'add' ? 'ops.credits.adjust.submitAdd' : 'ops.credits.adjust.submitRemove', { count: fmt.number(amount) }, amount) }}
            </Button>
          </form>
        </CardContent>
      </Card>
    </div>

    <section :aria-label="t('ops.credits.ledger.label')" class="min-w-0">
      <div class="mb-3">
        <h2 class="text-base font-semibold">{{ t('ops.credits.ledger.title') }}</h2>
        <p class="text-sm text-muted-foreground">{{ t('ops.credits.ledger.subtitle') }}</p>
      </div>
      <QueryError v-if="ledger.isError.value && !ledger.data.value" :error="ledger.error.value" @retry="ledger.refetch()" />
      <DataTable
        v-else
        v-model:page="page"
        v-model:per-page="perPage"
        :columns="columns"
        :rows="ledger.data.value?.data ?? []"
        row-key="id"
        :total="ledger.data.value?.meta.total ?? 0"
        :loading="ledger.isFetching.value"
        :label="t('ops.credits.ledger.label')"
        storage-key="credit-ledger"
        :per-page-options="[25, 50, 100]"
      >
        <template #cell-created_at="{ row }">
          <time :datetime="row.created_at" :title="fmt.dateTime(row.created_at)">{{ fmt.dateTime(row.created_at) }}</time>
        </template>
        <template #cell-delta="{ row }">
          <span :class="['font-semibold tabular', row.delta > 0 ? 'text-success' : 'text-destructive']">
            <span class="sr-only">{{ row.delta > 0 ? t('ops.credits.ledger.added', { value: fmt.number(row.delta) }) : t('ops.credits.ledger.spent', { value: fmt.number(-row.delta) }) }}</span>
            <span aria-hidden="true">{{ deltaText(row) }}</span>
          </span>
        </template>
        <template #cell-reason="{ row }">{{ t(`ops.credits.ledger.reasons.${row.reason}`) }}</template>
        <template #cell-balance_after="{ row }">{{ fmt.number(row.balance_after) }}</template>
        <template #cell-actor="{ row }">{{ row.actor?.username ?? '-' }}</template>
        <template #cell-note="{ row }"><span class="text-muted-foreground">{{ row.note || '-' }}</span></template>
        <template #cell-line_id="{ row }">
          <RouterLink v-if="row.line_id" :to="`/lines/${row.line_id}`" class="text-primary hover:underline" :aria-label="t('ops.credits.ledger.openLine', { id: row.line_id })">#{{ row.line_id }}</RouterLink>
          <span v-else class="text-muted-foreground">-</span>
        </template>
        <template #empty>{{ t('ops.credits.ledger.empty') }}</template>
      </DataTable>
    </section>
  </div>
</template>
