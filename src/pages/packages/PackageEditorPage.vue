<script setup lang="ts">
import { useMutation, useQuery, useQueryClient } from '@tanstack/vue-query'
import { useForm } from 'vee-validate'
import { ArrowLeft, ArrowRight } from '@lucide/vue'
import { createReusableTemplate } from '@vueuse/core'
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { toast } from 'vue-sonner'
import { z } from 'zod'
import { bouquetsApi } from '@/api/content'
import { groupsApi, packagesApi } from '@/api/ops'
import type { Package, PackageCreate } from '@/api/types'
import FormInput from '@/components/form/FormInput.vue'
import FormSelect from '@/components/form/FormSelect.vue'
import FormSwitch from '@/components/form/FormSwitch.vue'
import { Checkbox } from '@/components/ui/checkbox'
import { parseIsoDuration, toIsoDuration } from '@/lib/ops'
import { zodForm } from '@/lib/zod-form'
import { usePackageText } from './usePackageText'
import { groupName } from '@/lib/ops'
import { RouterLink, useRoute, useRouter } from 'vue-router'
import SkeletonList from '@/components/common/skeletons/SkeletonList.vue'
import PageHeader from '@/components/common/PageHeader.vue'
import QueryError from '@/components/common/QueryError.vue'
import WizardSteps from '@/components/common/WizardSteps.vue'
import { Button } from '@/components/ui/button'
import EditorShell from '@/pages/content/shared/EditorShell.vue'
import { useEditorGuard } from '@/pages/content/shared/lib'

/** Create (/packages/new) or edit (/packages/:id) a plan. */
const route = useRoute()
const router = useRouter()
const { t } = useI18n()
const qc = useQueryClient()
const text = usePackageText()

const id = computed(() => (route.params.id === 'new' ? null : Number(route.params.id)))
// ponytail: no GET /packages/:id, read the same list the plans page caches.
const list = useQuery({
  queryKey: ['ops', 'packages', 'all'],
  queryFn: () => packagesApi.list({ per_page: 200, sort: 'name' }),
  enabled: computed(() => id.value != null),
  meta: { silent: true },
})
const pkg = computed<Package | null>(() => (id.value == null ? null : (list.data.value?.data.find((p) => p.id === id.value) ?? null)))
const loading = computed(() => id.value != null && list.isPending.value)
const missing = computed(() => id.value != null && list.isSuccess.value && !pkg.value)

const bouquets = useQuery({ queryKey: ['ops', 'bouquets'], queryFn: bouquetsApi.all, meta: { silent: true }, retry: false })
const groups = useQuery({ queryKey: ['ops', 'groups', 'all'], queryFn: () => groupsApi.list({ per_page: 200 }), meta: { silent: true } })
const resellerGroups = computed(() => (groups.data.value?.data ?? []).filter((g) => g.role === 'reseller'))

type Unit = 'hours' | 'days' | 'months' | 'years'
/** Biggest unit that is set: P1M -> [1, months]. Mixed values keep only the biggest part. */
function split(iso: string | undefined, fallback: [number, Unit]): [number, Unit] {
  if (!iso) return fallback
  const d = parseIsoDuration(iso)
  for (const u of ['years', 'months', 'days', 'hours'] as const) if (d[u]) return [d[u], u]
  return fallback
}

const positive = z.coerce.number('validation.required').int('validation.invalid').min(1, 'validation.required')
const zero = z.coerce.number('validation.required').int('validation.invalid').min(0, 'validation.invalid')
const schema = z
  .object({
    name: z.string().trim().min(1, 'validation.required'),
    allow_official: z.boolean(),
    official_amount: positive,
    official_unit: z.enum(['days', 'months', 'years']),
    official_credits: zero,
    allow_trial: z.boolean(),
    trial_amount: positive,
    trial_unit: z.enum(['hours', 'days']),
    trial_credits: zero,
    max_connections: positive,
    allowed_outputs: z.array(z.enum(['ts', 'm3u8', 'mpd'])),
    is_restreamer: z.boolean(),
    forced_country: z.union([z.literal(''), z.string().regex(/^[A-Za-z]{2}$/, 'validation.invalid')]),
    bouquet_ids: z.array(z.number()),
    group_ids: z.array(z.number()),
  })
  .refine((v) => v.allow_official || v.allow_trial, { path: ['allow_official'], message: 'ops.packages.form.needOne' })
type Values = z.input<typeof schema>

function initial(p: Package | null): Values {
  const [oa, ou] = split(p?.official_duration, [1, 'months'])
  const [ta, tu] = split(p?.trial_duration, [4, 'hours'])
  return {
    name: p?.name ?? '',
    allow_official: p?.allow_official ?? true,
    official_amount: oa,
    official_unit: ou === 'hours' ? 'days' : ou,
    official_credits: p?.official_credits ?? 1,
    allow_trial: p?.allow_trial ?? true,
    trial_amount: ta,
    trial_unit: tu === 'hours' || tu === 'days' ? tu : 'days',
    trial_credits: p?.trial_credits ?? 0,
    max_connections: p?.max_connections ?? 1,
    allowed_outputs: p?.allowed_outputs ?? ['ts', 'm3u8'],
    is_restreamer: p?.is_restreamer ?? false,
    forced_country: p?.forced_country ?? '',
    bouquet_ids: p?.bouquet_ids ?? [],
    group_ids: p?.group_ids ?? [],
  }
}
const { handleSubmit, values, setFieldValue, resetForm, validate, isSubmitting, meta } = useForm({
  validationSchema: zodForm(schema),
  initialValues: initial(null),
  // Turning "Allow trials" (or "Sell as paid") off hides its fields. Without this their values are
  // dropped, the hidden fields fail validation and Next never moves on.
  keepValuesOnUnmount: true,
})
// Load the plan once it arrives, and again when the URL moves to another plan.
watch(() => [id.value, pkg.value?.id], () => (id.value == null || pkg.value) && resetForm({ values: initial(pkg.value) }), { immediate: true })
const dirty = computed(() => meta.value.dirty)

function iso(amount: unknown, unit: Unit) {
  return toIsoDuration({ [unit]: Number(amount) || 0 })
}
const preview = computed(() => ({
  official: text.official({ official_duration: iso(values.official_amount, values.official_unit ?? 'months'), official_credits: Number(values.official_credits) || 0, max_connections: Number(values.max_connections) || 1 }),
  trial: text.trial({ trial_duration: iso(values.trial_amount, values.trial_unit ?? 'hours'), trial_credits: Number(values.trial_credits) || 0, max_connections: Number(values.max_connections) || 1 }),
}))

function toggleIn(field: 'allowed_outputs' | 'bouquet_ids' | 'group_ids', item: string | number, on: boolean) {
  const cur = ((values[field] ?? []) as (string | number)[]).filter((x) => x !== item)
  setFieldValue(field, (on ? [...cur, item] : cur) as never)
}
const inList = (field: 'allowed_outputs' | 'bouquet_ids' | 'group_ids', item: string | number) =>
  ((values[field] ?? []) as (string | number)[]).includes(item)

const save = useMutation({
  mutationFn: (body: PackageCreate) => (id.value != null ? packagesApi.update(id.value, body) : packagesApi.create(body)),
  onSuccess: async (p) => {
    const isNew = id.value == null
    toast.success(t(isNew ? 'ops.packages.toast.created' : 'ops.packages.toast.saved', { name: p.name }))
    resetForm({ values: initial(p) })
    // The edit URL reads the cached list: put the saved plan in it before moving there.
    qc.setQueryData<{ data: Package[] }>(['ops', 'packages', 'all'], (old) => old && { ...old, data: [...old.data.filter((x) => x.id !== p.id), p] })
    void qc.invalidateQueries({ queryKey: ['ops', 'packages'] })
    // Same as the content editors: a new item moves to its edit URL, an edit stays here.
    if (isNew) await router.replace(`/packages/${p.id}`)
  },
})
const submit = handleSubmit((v) =>
  save.mutateAsync({
    name: v.name,
    allow_official: v.allow_official,
    official_duration: iso(v.official_amount, v.official_unit),
    official_credits: v.official_credits,
    allow_trial: v.allow_trial,
    trial_duration: iso(v.trial_amount, v.trial_unit),
    trial_credits: v.trial_credits,
    max_connections: v.max_connections,
    allowed_outputs: v.allowed_outputs,
    is_restreamer: v.is_restreamer,
    forced_country: v.forced_country ? v.forced_country.toUpperCase() : null,
    bouquet_ids: v.bouquet_ids,
    group_ids: v.group_ids,
  }),
  ({ errors }) => {
    if (id.value == null) step.value = firstBadStep(errors)
  },
)

// New plans are a wizard: basics, limits, content, review. Editing keeps the single page.
const [DefinePackageFields, ReusePackageFields] = createReusableTemplate()
const STEPS = ['basics', 'limits', 'content', 'review'] as const
const FIELDS: string[][] = [
  ['name', 'allow_official', 'official_amount', 'official_unit', 'official_credits', 'allow_trial', 'trial_amount', 'trial_unit', 'trial_credits'],
  ['max_connections', 'forced_country', 'allowed_outputs', 'is_restreamer'],
  ['bouquet_ids', 'group_ids'],
]
const step = ref(0)
const firstBadStep = (errors: Partial<Record<string, string | undefined>>) => {
  const i = FIELDS.findIndex((f) => f.some((n) => errors[n]))
  return i < 0 ? step.value : i
}
// Whole form check (the "paid or trial" rule spans fields), then stop at the first step with an error.
async function next() {
  const { errors } = await validate()
  const bad = firstBadStep(errors)
  if (bad < step.value || FIELDS[step.value]?.some((n) => errors[n as keyof typeof errors])) step.value = bad
  else step.value++
}
const show = (i: number) => id.value != null || step.value === i
const review = computed<[string, string][]>(() => [
  [t('ops.packages.form.name'), values.name ?? ''],
  [t('ops.packages.official'), values.allow_official ? preview.value.official : t('ops.packages.notSold')],
  [t('ops.packages.trial'), values.allow_trial ? preview.value.trial : t('ops.packages.noTrial')],
  [t('ops.packages.form.outputs'), (values.allowed_outputs ?? []).map((o) => ({ ts: 'TS', m3u8: 'HLS', mpd: 'DASH' })[o]).join(', ') || '-'],
  [t('ops.packages.form.restreamer'), t(values.is_restreamer ? 'ops.common.yes' : 'ops.common.no')],
  [t('ops.packages.form.country'), values.forced_country ? values.forced_country.toUpperCase() : '-'],
  [t('ops.packages.form.bouquets'), t('ops.packages.wizard.bouquetCount', { count: values.bouquet_ids?.length ?? 0 }, values.bouquet_ids?.length ?? 0)],
  [t('ops.packages.form.groups'), resellerGroups.value.filter((g) => values.group_ids?.includes(g.id)).map((g) => groupName(g.name)).join(', ') || '-'],
])

const unitOptions = (units: Unit[]) => units.map((u) => ({ value: u, label: t(`ops.packages.units.${u}`) }))
useEditorGuard(dirty, () => (isSubmitting.value ? undefined : id.value != null || step.value === 3 ? submit() : next()))
const title = computed(() => (pkg.value ? t('ops.packages.form.editTitle', { name: pkg.value.name }) : t('ops.packages.form.createTitle')))
const checkRow = 'flex min-h-10 items-center gap-2.5 rounded-md px-1 text-sm'
</script>

<template>
  <DefinePackageFields>
<div v-show="show(0)" class="flex flex-col gap-6">
      <FormInput name="name" :label="t('ops.packages.form.name')" :placeholder="t('ops.packages.form.namePlaceholder')" />

      <fieldset class="flex flex-col gap-4 rounded-xl border p-4">
        <legend class="px-1 text-sm font-semibold">{{ t('ops.packages.form.paid') }}</legend>
        <FormSwitch name="allow_official" :label="t('ops.packages.form.allowOfficial')" :description="t('ops.packages.form.allowOfficialHint')" />
        <div v-if="values.allow_official" class="grid grid-cols-2 gap-3 sm:grid-cols-3">
          <FormInput name="official_amount" type="number" inputmode="numeric" :label="t('ops.packages.form.duration')" />
          <FormSelect name="official_unit" :label="t('ops.packages.form.durationUnit')" :options="unitOptions(['days', 'months', 'years'])" />
          <div class="col-span-2 sm:col-span-1">
            <FormInput name="official_credits" type="number" inputmode="numeric" :label="t('ops.packages.form.cost')" :description="t('ops.packages.form.costHint')" />
          </div>
        </div>
        <p v-if="values.allow_official" class="text-sm text-muted-foreground" aria-live="polite">{{ t('ops.packages.form.summary') }}: <span class="font-medium text-foreground">{{ preview.official }}</span></p>
      </fieldset>

      <fieldset class="flex flex-col gap-4 rounded-xl border p-4">
        <legend class="px-1 text-sm font-semibold">{{ t('ops.packages.form.trialSection') }}</legend>
        <FormSwitch name="allow_trial" :label="t('ops.packages.form.allowTrial')" :description="t('ops.packages.form.allowTrialHint')" />
        <div v-if="values.allow_trial" class="grid grid-cols-2 gap-3 sm:grid-cols-3">
          <FormInput name="trial_amount" type="number" inputmode="numeric" :label="t('ops.packages.form.duration')" />
          <FormSelect name="trial_unit" :label="t('ops.packages.form.durationUnit')" :options="unitOptions(['hours', 'days'])" />
          <div class="col-span-2 sm:col-span-1">
            <FormInput name="trial_credits" type="number" inputmode="numeric" :label="t('ops.packages.form.cost')" :description="t('ops.packages.form.trialCostHint')" />
          </div>
        </div>
        <p v-if="values.allow_trial" class="text-sm text-muted-foreground" aria-live="polite">{{ t('ops.packages.form.summary') }}: <span class="font-medium text-foreground">{{ preview.trial }}</span></p>
      </fieldset>

</div>
<div v-show="show(1)" class="flex flex-col gap-6">
      <fieldset class="flex flex-col gap-4">
        <legend class="mb-1 text-sm font-semibold">{{ t('ops.packages.form.limits') }}</legend>
        <div class="grid gap-4 sm:grid-cols-2">
          <FormInput name="max_connections" type="number" inputmode="numeric" :label="t('ops.packages.form.maxConnections')" :description="t('ops.packages.form.maxConnectionsHint')" />
          <FormInput name="forced_country" plain autocomplete="off" :label="t('ops.packages.form.country')" :description="t('ops.packages.form.countryHint')" />
        </div>
        <div>
          <p class="text-sm font-medium">{{ t('ops.packages.form.outputs') }}</p>
          <p class="mb-1 text-[13px] text-muted-foreground">{{ t('ops.packages.form.outputsHint') }}</p>
          <div class="flex gap-4">
            <label v-for="o in (['ts', 'm3u8', 'mpd'] as const)" :key="o" :class="checkRow">
              <Checkbox :model-value="inList('allowed_outputs', o)" @update:model-value="(v) => toggleIn('allowed_outputs', o, v === true)" />
              {{ ({ ts: 'TS', m3u8: 'HLS', mpd: 'DASH' })[o] }}
            </label>
          </div>
        </div>
        <FormSwitch name="is_restreamer" :label="t('ops.packages.form.restreamer')" :description="t('ops.packages.form.restreamerHint')" />
      </fieldset>

</div>
<div v-show="show(2)" class="flex flex-col gap-6">
      <fieldset>
        <legend class="text-sm font-semibold">{{ t('ops.packages.form.bouquets') }}</legend>
        <p class="mb-1 text-[13px] text-muted-foreground">{{ t('ops.packages.form.bouquetsHint') }}</p>
        <!-- Without a channel package the client logs in and sees nothing (persona-owner task 7). -->
        <p v-if="!values.bouquet_ids?.length" class="mb-1 rounded-lg border border-warning/40 bg-warning/10 px-3 py-2 text-[13px]" role="status">
          {{ t('ops.packages.form.noBouquetWarn') }} <RouterLink to="/bouquets" class="font-medium underline-offset-4 hover:underline">{{ t('ops.packages.form.goBouquets') }}</RouterLink>
        </p>
        <SkeletonList v-if="bouquets.isPending.value" check :rows="4" class="grid gap-x-4 sm:grid-cols-2" />
        <p v-else-if="!bouquets.data.value?.length" class="text-sm text-muted-foreground">{{ t('ops.packages.form.noBouquets') }}</p>
        <div v-else class="grid max-h-48 gap-x-4 overflow-y-auto sm:grid-cols-2">
          <label v-for="b in bouquets.data.value" :key="b.id" :class="checkRow">
            <Checkbox :model-value="inList('bouquet_ids', b.id)" @update:model-value="(v) => toggleIn('bouquet_ids', b.id, v === true)" />
            <span class="truncate">{{ b.name }}</span>
          </label>
        </div>
      </fieldset>

      <fieldset>
        <legend class="text-sm font-semibold">{{ t('ops.packages.form.groups') }}</legend>
        <p class="mb-1 text-[13px] text-muted-foreground">{{ t('ops.packages.form.groupsHint') }}</p>
        <p v-if="!resellerGroups.length" class="text-sm text-muted-foreground">{{ t('ops.packages.form.noGroups') }}</p>
        <div v-else class="grid gap-x-4 sm:grid-cols-2">
          <label v-for="g in resellerGroups" :key="g.id" :class="checkRow">
            <Checkbox :model-value="inList('group_ids', g.id)" @update:model-value="(v) => toggleIn('group_ids', g.id, v === true)" />
            <span class="truncate">{{ groupName(g.name) }}</span>
          </label>
        </div>
      </fieldset>
</div>
  </DefinePackageFields>
  <QueryError v-if="list.isError.value" :error="list.error.value" @retry="list.refetch()" />
  <template v-else-if="id == null">
    <RouterLink to="/packages" class="mb-3 inline-flex items-center gap-1.5 rounded-md text-sm text-muted-foreground hover:text-foreground"><ArrowLeft class="size-4" aria-hidden="true" /> {{ t('ops.users.detail.back') }}</RouterLink>
    <PageHeader :title="title" />
    <WizardSteps :steps="STEPS.map((s) => t(`ops.packages.wizard.${s}`))" :current="step" :label="t('ops.wizard.steps')" @go="(i) => (step = i)" />
    <form class="flex max-w-3xl flex-col gap-6 rounded-xl border bg-card p-4 sm:p-6" @submit.prevent="step === 3 ? submit() : next()">
      <ReusePackageFields />
      <div v-if="step === 3" class="flex flex-col gap-3">
        <p class="text-sm text-muted-foreground">{{ t('ops.wizard.review') }}</p>
        <dl class="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-2 text-sm">
          <template v-for="[k, v] in review" :key="k">
            <dt class="text-muted-foreground">{{ k }}</dt>
            <dd class="font-medium break-words">{{ v }}</dd>
          </template>
        </dl>
      </div>
      <div class="flex flex-wrap justify-end gap-2 border-t pt-4">
        <Button v-if="step > 0" type="button" variant="outline" size="lg" class="mr-auto" @click="step--"><ArrowLeft /> {{ t('common.back') }}</Button>
        <Button v-if="step < 3" type="submit" size="lg">{{ t('common.next') }} <ArrowRight /></Button>
        <Button v-else type="submit" size="lg" :disabled="isSubmitting">{{ t('ops.packages.form.create') }}</Button>
      </div>
    </form>
  </template>
  <EditorShell
    v-else
    :is-new="id == null"
    :title="missing ? t('notFound.title') : title"
    back-to="/packages"
    :back-label="t('ops.users.detail.back')"
    :sections="[]"
    :dirty="dirty"
    :saving="isSubmitting"
    :loading="loading"
    :save-label="id == null ? t('ops.packages.form.create') : t('ops.packages.form.save')"
    @save="submit"
  >
    <p v-if="missing" class="text-sm text-muted-foreground">{{ t('notFound.body') }}</p>
    <form v-else id="package-form" class="flex max-w-3xl flex-col gap-6 rounded-xl border bg-card p-4 sm:p-6" @submit.prevent="submit">
      <ReusePackageFields />
    </form>
  </EditorShell>
</template>
