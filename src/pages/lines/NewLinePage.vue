<script setup lang="ts">
import { Dices, Gift, Package as PackageIcon } from '@lucide/vue'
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
import QueryError from '@/components/common/QueryError.vue'
import FormInput from '@/components/form/FormInput.vue'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import EditorSection from '@/pages/content/shared/EditorSection.vue'
import EditorShell from '@/pages/content/shared/EditorShell.vue'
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

const { handleSubmit, setFieldValue, setErrors, isFieldDirty, isSubmitting } = useForm({
  validationSchema: zodForm(lineSchema),
  initialValues: { username: randomLogin(), password: randomPassword(), connection_policy: 'kick_oldest' as const, owner_id: String(auth.user?.id ?? '') },
})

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
  if (isReseller.value && (!pkg.value || short.value)) return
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
  <EditorShell
    :title="isReseller ? t('navReseller.newLine') : t('ops.lines.newLine')"
    back-to="/lines"
    :back-label="t('ops.lines.backToList')"
    :sections="[
      { id: 'plan', label: t('ops.lines.plan') },
      { id: 'login', label: t('ops.lines.loginTitle') },
      { id: 'client', label: t('ops.lines.clientTitle') },
      { id: 'rules', label: t('ops.lines.accessRules') },
    ]"
    :dirty="false"
    :saving="isSubmitting"
    is-new
    :save-label="submitText"
    :above-bottom-nav="isReseller"
    @save="onSubmit"
  >
    <NoCreditsBanner />
    <form class="flex flex-col gap-6" novalidate @submit.prevent="onSubmit">
      <EditorSection id="plan" :title="t('ops.lines.plan')" :description="t('ops.lines.newSubtitle')">
        <div class="flex rounded-lg bg-muted p-1" role="group" :aria-label="t('ops.lines.type')">
          <button type="button" :class="seg(kind === 'trial')" :aria-pressed="kind === 'trial'" @click="kind = 'trial'"><Gift class="size-4" /> {{ t('status.trial') }}</button>
          <button type="button" :class="seg(kind === 'paid')" :aria-pressed="kind === 'paid'" @click="kind = 'paid'"><PackageIcon class="size-4" /> {{ t('ops.lines.paid') }}</button>
        </div>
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
        <button v-if="!isReseller && plans.length" type="button" class="self-start text-sm text-muted-foreground underline-offset-4 hover:underline" @click="packageId = null">
          {{ t('ops.lines.noPackage') }}
        </button>
      </EditorSection>

      <EditorSection id="login" :title="t('ops.lines.loginTitle')" :description="t('ops.lines.loginHint')">
        <div class="grid gap-4 sm:grid-cols-2">
          <div class="flex flex-col gap-1">
            <FormInput name="username" plain autocomplete="off" :label="t('ops.access.username')" />
            <Button type="button" variant="ghost" size="sm" class="self-start" @click="setFieldValue('username', randomLogin())"><Dices /> {{ t('ops.lines.newUsername') }}</Button>
          </div>
          <div class="flex flex-col gap-1">
            <FormInput name="password" plain autocomplete="off" :label="t('ops.access.password')" />
            <Button type="button" variant="ghost" size="sm" class="self-start" @click="setFieldValue('password', randomPassword())"><Dices /> {{ t('ops.lines.newPassword') }}</Button>
          </div>
        </div>
      </EditorSection>

      <EditorSection id="client" :title="t('ops.lines.clientTitle')" :description="t('ops.lines.clientHint')">
        <div class="grid gap-4 sm:grid-cols-2">
          <FormInput name="client_name" autocomplete="off" :label="t('ops.lines.clientName')" :description="t('ops.lines.clientNameHint')" />
          <FormInput name="client_phone" type="tel" inputmode="tel" autocomplete="off" :label="t('ops.lines.clientPhone')" :description="t('ops.lines.clientPhoneHint', { cc: auth.user?.phone_country_code || '55' })" />
          <FormInput name="client_telegram" autocomplete="off" :label="t('ops.lines.clientTelegram')" :description="t('ops.lines.clientTelegramHint')" />
          <FormInput name="client_email" type="email" inputmode="email" autocomplete="off" :label="t('ops.lines.clientEmail')" :description="t('ops.lines.clientEmailHint')" />
          <FormInput name="reseller_notes" :label="t('ops.lines.clientNote')" :description="t('ops.lines.clientNoteHint')" />
        </div>
      </EditorSection>

      <EditorSection id="rules" :title="t('ops.lines.accessRules')" :description="t('ops.lines.accessRulesHint')">
        <LineAdvancedFields show-expiry />
      </EditorSection>

      <ModuleFormFields ref="modFields" form="line" />
    </form>

    <template #footer>
      <p v-if="isReseller && (short || cost > 0)" :class="['text-sm tabular', short ? 'font-medium text-destructive' : 'text-muted-foreground']" aria-live="polite">
        {{ short ? t('ops.renew.notEnough', { need: fmt.number(cost), have: fmt.number(balance) }, cost) : t('ops.lines.balanceAfter', { count: fmt.number(balance - cost) }, balance - cost) }}
      </p>
    </template>
  </EditorShell>

  <AccessDialog v-model:open="accessOpen" :line="created" />
</template>
