<script setup lang="ts">
import { ChevronDown, Dices, Gift, Package as PackageIcon, UserPlus } from '@lucide/vue'
import { useMutation, useQuery, useQueryClient } from '@tanstack/vue-query'
import { useForm } from 'vee-validate'
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { RouterLink, useRoute, useRouter } from 'vue-router'
import { toast } from 'vue-sonner'
import { authApi } from '@/api/auth'
import { ApiError } from '@/api/client'
import { toastError } from '@/api/errors'
import { linesApi, packagesApi } from '@/api/ops'
import type { Line, LineCreate, Package } from '@/api/types'
import EmptyState from '@/components/common/EmptyState.vue'
import PageHeader from '@/components/common/PageHeader.vue'
import QueryError from '@/components/common/QueryError.vue'
import FormInput from '@/components/form/FormInput.vue'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { useFormat } from '@/composables/useFormat'
import { randomLogin, randomPassword } from '@/lib/ops'
import { zodForm } from '@/lib/zod-form'
import ModuleFormFields from '@/modules/ModuleFormFields.vue'
import { useAuthStore } from '@/stores/auth'
import AccessDialog from './AccessDialog.vue'
import { useDurationLabel } from './duration'
import LineAdvancedFields from './LineAdvancedFields.vue'
import { advancedPayload, lineSchema, serverFieldErrors } from './lineForm'
import NoCreditsBanner from './NoCreditsBanner.vue'

/**
 * Fast create: type, plan, login. The button shows the cost and the balance after.
 * On success the Access dialog opens with WhatsApp ready.
 */
const { t } = useI18n()
const fmt = useFormat()
const auth = useAuthStore()
const route = useRoute()
const router = useRouter()
const qc = useQueryClient()
const durationLabel = useDurationLabel()
const isReseller = computed(() => auth.role === 'reseller')

const kind = ref<'trial' | 'paid'>(route.query.type === 'trial' ? 'trial' : 'paid')
const packages = useQuery({
  queryKey: ['packages', 'all'],
  queryFn: () => packagesApi.list({ per_page: 200 }).then((r) => r.data),
  staleTime: 60_000,
  meta: { silent: true },
})
const plans = computed(() => (packages.data.value ?? []).filter((p) => (kind.value === 'trial' ? p.allow_trial : p.allow_official)))
const packageId = ref<number | null>(null)
watch(
  plans,
  (list) => {
    if (!list.some((p) => p.id === packageId.value)) packageId.value = list[0]?.id ?? null
  },
  { immediate: true },
)
const pkg = computed(() => plans.value.find((p) => p.id === packageId.value))
const costOf = (p: Package | undefined) => (kind.value === 'trial' ? (p?.trial_credits ?? 0) : (p?.official_credits ?? 0))
const cost = computed(() => (isReseller.value ? costOf(pkg.value) : 0))
const balance = computed(() => auth.user?.credits ?? 0)
const short = computed(() => cost.value > balance.value)

const showMore = ref(!isReseller.value)
const { handleSubmit, setFieldValue, setErrors, isFieldDirty, isSubmitting } = useForm({
  validationSchema: zodForm(lineSchema),
  initialValues: { username: randomLogin(), password: randomPassword(), connection_policy: 'kick_oldest' as const, owner_id: String(auth.user?.id ?? '') },
})
function regenerate() {
  setFieldValue('username', randomLogin())
  setFieldValue('password', randomPassword())
}

const created = ref<Line | null>(null)
const accessOpen = ref(false)
watch(accessOpen, (v) => {
  if (!v && created.value) void router.push(isReseller.value ? '/lines' : `/lines/${created.value.id}`)
})

const modFields = ref<{ save: (id: number) => Promise<void> } | null>(null)
const create = useMutation({
  mutationFn: (body: LineCreate) => linesApi.create(body),
  meta: { silent: true },
})
const onSubmit = handleSubmit(async (v) => {
  try {
    // is_restreamer and enabled have server defaults; resellers may not send is_restreamer at all.
    const body = {
      ...advancedPayload(v, isFieldDirty, !isReseller.value),
      username: v.username,
      password: v.password,
      reseller_notes: v.reseller_notes || undefined,
      package_id: pkg.value?.id,
      trial: kind.value === 'trial',
    } as LineCreate
    const line = await create.mutateAsync(body)
    // Module fields save after the line exists. A failing module does not undo the line.
    await modFields.value?.save(line.id).catch(toastError)
    void qc.invalidateQueries({ queryKey: ['lines'] })
    if (isReseller.value) void authApi.me().then((me) => (auth.user = me))
    toast.success(t('ops.lines.created'))
    created.value = line
    accessOpen.value = true
  } catch (e) {
    const fields = serverFieldErrors(e)
    if (fields) setErrors(fields)
    else if (e instanceof ApiError && e.code === 'insufficient_credits')
      toast.error(t('ops.renew.notEnough', { need: fmt.number(cost.value), have: fmt.number(balance.value) }, cost.value))
    else if (e instanceof ApiError && (e.code === 'trials_not_allowed' || e.code === 'no_trials_left')) toast.error(t(`ops.lines.${e.code === 'no_trials_left' ? 'noTrialsLeft' : 'trialsNotAllowed'}`))
    else toastError(e)
  }
})

const submitText = computed(() => {
  if (kind.value === 'trial') return cost.value ? t('ops.lines.createTrialFor', { count: fmt.number(cost.value) }, cost.value) : t('ops.lines.createTrialFree')
  if (!isReseller.value) return t('ops.lines.createLine')
  return cost.value ? t('ops.lines.createFor', { count: fmt.number(cost.value) }, cost.value) : t('ops.lines.createFree')
})
const seg = (on: boolean) =>
  ['flex h-11 flex-1 items-center justify-center gap-2 rounded-md px-3 text-sm font-medium transition-colors md:h-9', on ? 'bg-card text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground']
</script>

<template>
  <div class="mx-auto w-full max-w-2xl">
    <PageHeader :title="isReseller ? t('navReseller.newLine') : t('ops.lines.newLine')" :description="t('ops.lines.newSubtitle')" />

    <NoCreditsBanner />
    <form class="flex flex-col gap-6 pb-28 md:pb-0" novalidate @submit.prevent="onSubmit">
      <!-- 1. Type -->
      <div class="flex rounded-lg bg-muted p-1" role="group" :aria-label="t('ops.lines.type')">
        <button type="button" :class="seg(kind === 'trial')" :aria-pressed="kind === 'trial'" @click="kind = 'trial'"><Gift class="size-4" /> {{ t('status.trial') }}</button>
        <button type="button" :class="seg(kind === 'paid')" :aria-pressed="kind === 'paid'" @click="kind = 'paid'"><PackageIcon class="size-4" /> {{ t('ops.lines.paid') }}</button>
      </div>

      <!-- 2. Plan -->
      <fieldset>
        <legend class="mb-2 text-sm font-medium">{{ t('ops.lines.plan') }}</legend>
        <QueryError v-if="packages.error.value" :error="packages.error.value" @retry="packages.refetch()" />
        <div v-else-if="packages.isPending.value" class="grid gap-2 sm:grid-cols-2"><Skeleton v-for="i in 2" :key="i" class="h-20" /></div>
        <EmptyState v-else-if="!plans.length" :icon="PackageIcon" :title="t('ops.lines.noPlans')" :description="isReseller ? t('ops.lines.noPlansReseller') : t('ops.lines.noPlansAdmin')">
          <Button v-if="!isReseller" as-child variant="outline"><RouterLink to="/packages">{{ t('ops.lines.goPackages') }}</RouterLink></Button>
        </EmptyState>
        <div v-else class="grid gap-2 sm:grid-cols-2" role="radiogroup" :aria-label="t('ops.lines.plan')">
          <button
            v-for="p in plans"
            :key="p.id"
            type="button"
            role="radio"
            :aria-checked="packageId === p.id"
            :class="[
              'flex min-h-20 flex-col items-start gap-1 rounded-xl border bg-card p-3 text-left transition-colors',
              packageId === p.id ? 'border-primary ring-2 ring-primary/30' : 'hover:bg-muted/50',
            ]"
            @click="packageId = p.id"
          >
            <span class="font-medium">{{ p.name }}</span>
            <span class="text-[13px] text-muted-foreground">
              {{ durationLabel(kind === 'trial' ? p.trial_duration : p.official_duration) }}
              · {{ t('ops.lines.screens', { count: p.max_connections ?? 1 }, p.max_connections ?? 1) }}
              <template v-if="isReseller">· {{ costOf(p) ? t('ops.lines.credits', { count: fmt.number(costOf(p)) }, costOf(p)) : t('ops.lines.free') }}</template>
            </span>
          </button>
        </div>
        <button v-if="!isReseller && plans.length" type="button" class="mt-2 text-sm text-muted-foreground underline-offset-4 hover:underline" @click="packageId = null">
          {{ t('ops.lines.noPackage') }}
        </button>
      </fieldset>

      <!-- 3. Login -->
      <div class="grid gap-4 sm:grid-cols-2">
        <FormInput name="username" plain autocomplete="off" :label="t('ops.access.username')" />
        <FormInput name="password" plain autocomplete="off" :label="t('ops.access.password')" />
        <Button type="button" variant="ghost" size="sm" class="justify-self-start sm:col-span-2" @click="regenerate"><Dices /> {{ t('ops.lines.regenerate') }}</Button>
        <FormInput name="client_name" autocomplete="off" :label="t('ops.lines.clientName')" :description="t('ops.lines.clientNameHint')" />
        <FormInput name="client_phone" type="tel" inputmode="tel" autocomplete="off" :label="t('ops.lines.clientPhone')" :description="t('ops.lines.clientPhoneHint', { cc: auth.user?.phone_country_code || '55' })" />
        <FormInput name="reseller_notes" class="sm:col-span-2" :label="t('ops.lines.clientNote')" :description="t('ops.lines.clientNoteHint')" />
      </div>

      <!-- More options -->
      <div class="rounded-xl border">
        <button type="button" class="flex min-h-12 w-full items-center justify-between px-4 text-sm font-medium" :aria-expanded="showMore" @click="showMore = !showMore">
          {{ t('ops.lines.moreOptions') }}
          <ChevronDown :class="['size-4 transition-transform', showMore && 'rotate-180']" aria-hidden="true" />
        </button>
        <div v-show="showMore" class="border-t p-4"><LineAdvancedFields show-expiry /></div>
      </div>

      <ModuleFormFields ref="modFields" form="line" />

      <!-- Submit: pinned on phones, above the bottom bar -->
      <div :class="['fixed inset-x-0 z-20', isReseller ? 'bottom-[calc(56px+env(safe-area-inset-bottom))]' : 'bottom-0 pb-[max(0.75rem,env(safe-area-inset-bottom))]']" class=" border-t bg-background/95 p-3 backdrop-blur md:static md:border-0 md:bg-transparent md:p-0">
        <div class="mx-auto flex max-w-2xl flex-col gap-1.5 md:flex-row md:items-center md:justify-between">
          <p v-if="isReseller && (short || cost > 0)" :class="['text-sm tabular', short ? 'font-medium text-destructive' : 'text-muted-foreground']" aria-live="polite">
            {{ short ? t('ops.renew.notEnough', { need: fmt.number(cost), have: fmt.number(balance) }, cost) : t('ops.lines.balanceAfter', { count: fmt.number(balance - cost) }, balance - cost) }}
          </p>
          <span v-else />
          <Button type="submit" size="lg" class="h-12 text-base md:h-10 md:text-sm" :disabled="(isReseller && (!pkg || short)) || isSubmitting">
            <UserPlus /> {{ submitText }}
          </Button>
        </div>
      </div>
    </form>

    <AccessDialog v-model:open="accessOpen" :line="created" />
  </div>
</template>
