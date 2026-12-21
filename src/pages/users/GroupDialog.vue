<script setup lang="ts">
import { useMutation, useQuery, useQueryClient } from '@tanstack/vue-query'
import { useForm } from 'vee-validate'
import { computed, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { toast } from 'vue-sonner'
import { z } from 'zod'
import { groupsApi } from '@/api/ops'
import type { UserGroup, UserGroupCreate } from '@/api/types'
import ResponsiveDialog from '@/components/common/ResponsiveDialog.vue'
import FormInput from '@/components/form/FormInput.vue'
import FormSwitch from '@/components/form/FormSwitch.vue'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { zodForm } from '@/lib/zod-form'
import LoadingRegion from '@/components/common/skeletons/LoadingRegion.vue'
import SkeletonList from '@/components/common/skeletons/SkeletonList.vue'
import { creditField } from '@/lib/credits'

/** Create or edit a user group: permissions picker plus reseller limits. */
const props = defineProps<{ group: UserGroup | null }>()
const open = defineModel<boolean>('open', { default: false })
const { t, te } = useI18n()
const qc = useQueryClient()

const perms = useQuery({ queryKey: ['ops', 'permissions'], queryFn: groupsApi.permissions, staleTime: Infinity })

const int = z.coerce.number('validation.invalid').int('validation.invalid').min(0, 'validation.invalid')
const schema = z.object({
  name: z.string().trim().min(1, 'validation.required'),
  role: z.enum(['admin', 'reseller']),
  require_2fa: z.boolean(),
  permissions: z.array(z.string()),
  limits: z.object({
    max_trials_per_day: int,
    can_create_subresellers: z.boolean(),
    subreseller_price: creditField(0),
    allow_change_bouquets: z.boolean(),
    allow_line_restrictions: z.boolean(),
    min_username_length: int,
    min_password_length: int,
    can_view_connection_ips: z.boolean(),
  }),
})
type Values = z.input<typeof schema>

function initial(g: UserGroup | null): Values {
  const l = g?.limits ?? {}
  return {
    name: g?.name ?? '',
    role: g?.role ?? 'reseller',
    require_2fa: g?.require_2fa ?? false,
    permissions: g?.permissions ?? ['lines:read', 'lines:write', 'packages:read', 'connections:read', 'tickets:read', 'tickets:write'],
    limits: {
      max_trials_per_day: l.max_trials_per_day ?? 0,
      can_create_subresellers: l.can_create_subresellers ?? false,
      subreseller_price: l.subreseller_price ?? 0,
      allow_change_bouquets: l.allow_change_bouquets ?? false,
      allow_line_restrictions: l.allow_line_restrictions ?? false,
      min_username_length: l.min_username_length ?? 0,
      min_password_length: l.min_password_length ?? 0,
      can_view_connection_ips: l.can_view_connection_ips ?? false,
    },
  }
}
const { handleSubmit, values, setFieldValue, resetForm, isSubmitting } = useForm({ validationSchema: zodForm(schema), initialValues: initial(props.group) })
watch(open, (v) => v && resetForm({ values: initial(props.group) }))

const fullAccess = computed(() => values.permissions?.includes('*'))
const areas = computed(() => {
  const byArea = new Map<string, string[]>()
  for (const p of perms.data.value ?? []) {
    if (!p.roles.includes(values.role ?? 'reseller')) continue
    const area = p.name.split(':')[0] ?? p.name
    byArea.set(area, [...(byArea.get(area) ?? []), p.name])
  }
  return [...byArea.entries()].map(([area, names]) => ({ area, names }))
})
const areaLabel = (a: string) => (te(`ops.groups.areas.${a}`) ? t(`ops.groups.areas.${a}`) : a)
const verbLabel = (p: string) => {
  const v = p.split(':')[1] ?? p
  return te(`ops.groups.verbs.${v}`) ? t(`ops.groups.verbs.${v}`) : v
}
const has = (p: string) => (values.permissions ?? []).includes(p)
function setPerm(p: string, on: boolean) {
  const cur = (values.permissions ?? []).filter((x) => x !== p)
  setFieldValue('permissions', on ? [...cur, p] : cur)
}
function setArea(names: string[], on: boolean) {
  const cur = (values.permissions ?? []).filter((x) => !names.includes(x))
  setFieldValue('permissions', on ? [...cur, ...names] : cur)
}
const areaState = (names: string[]) => (names.every(has) ? true : names.some(has) ? 'indeterminate' : false)

const save = useMutation({
  mutationFn: (body: UserGroupCreate) => (props.group ? groupsApi.update(props.group.id, body) : groupsApi.create(body)),
  onSuccess: (g) => {
    toast.success(t(props.group ? 'ops.groups.toast.saved' : 'ops.groups.toast.created', { name: g.name }))
    void qc.invalidateQueries({ queryKey: ['ops', 'groups'] })
    open.value = false
  },
})
const submit = handleSubmit((v) => {
  const body: UserGroupCreate = { name: v.name, role: v.role, require_2fa: v.require_2fa, permissions: v.permissions }
  if (v.role === 'reseller') body.limits = v.limits
  if (props.group) delete (body as Partial<UserGroupCreate>).role
  return save.mutateAsync(body)
})
</script>

<template>
  <ResponsiveDialog
    v-model:open="open"
    :title="group ? t('ops.groups.form.editTitle', { name: group.name }) : t('ops.groups.form.createTitle')"
    class="sm:max-w-2xl"
  >
    <form id="group-form" class="flex max-h-[70dvh] flex-col gap-5 overflow-x-hidden overflow-y-auto pr-1 pb-2" @submit.prevent="submit">
      <FormInput name="name" :label="t('ops.groups.form.name')" :placeholder="t('ops.groups.form.namePlaceholder')" />
      <!-- Staff roles are made on the Roles page; this dialog is for reseller groups. -->
      <FormSwitch name="require_2fa" :label="t('ops.groups.form.require2fa')" :description="t('ops.groups.form.require2faHint')" />

      <fieldset class="flex flex-col gap-3">
        <legend class="mb-1 text-sm font-semibold">{{ t('ops.groups.form.permissions') }}</legend>
        <p v-if="fullAccess" class="rounded-lg bg-accent/50 px-3 py-2 text-sm">{{ t('ops.groups.form.fullAccessHint') }}</p>
        <template v-else>
          <p class="-mt-2 text-[13px] text-muted-foreground">{{ t('ops.groups.form.permissionsHint') }}</p>
          <LoadingRegion v-if="perms.isPending.value" class="grid gap-2 sm:grid-cols-2">
            <div v-for="i in 4" :key="i" class="rounded-lg border p-3"><SkeletonList check bare :rows="3" /></div>
          </LoadingRegion>
          <div v-else class="grid gap-2 sm:grid-cols-2">
            <div v-for="a in areas" :key="a.area" class="rounded-lg border p-3">
              <label class="flex min-h-8 items-center gap-2.5 text-sm font-medium">
                <Checkbox
                  :model-value="areaState(a.names)"
                  :aria-label="t('ops.groups.form.selectAll', { area: areaLabel(a.area) })"
                  @update:model-value="(v) => setArea(a.names, v === true)"
                />
                {{ areaLabel(a.area) }}
              </label>
              <p v-if="te(`ops.groups.areaHints.${a.area}`)" class="pl-6 text-[13px] text-muted-foreground">{{ t(`ops.groups.areaHints.${a.area}`) }}</p>
              <div class="mt-1 flex flex-col gap-0.5 pl-6">
                <label v-for="p in a.names" :key="p" class="flex min-h-8 items-center gap-2.5 text-sm text-muted-foreground" :title="perms.data.value?.find((x) => x.name === p)?.description">
                  <Checkbox :model-value="has(p)" @update:model-value="(v) => setPerm(p, v === true)" />
                  {{ verbLabel(p) }}
                </label>
              </div>
            </div>
          </div>
        </template>
      </fieldset>

      <fieldset v-if="values.role === 'reseller'" class="flex flex-col gap-4">
        <legend class="mb-1 text-sm font-semibold">{{ t('ops.groups.form.limits') }}</legend>
        <p class="-mt-3 text-[13px] text-muted-foreground">{{ t('ops.groups.form.limitsHint') }}</p>
        <div class="grid gap-4 sm:grid-cols-2">
          <FormInput name="limits.max_trials_per_day" type="number" inputmode="numeric" :label="t('ops.groups.form.maxTrials')" :description="t('ops.groups.form.maxTrialsHint')" />
          <FormInput name="limits.subreseller_price" type="number" step="0.01" inputmode="decimal" :label="t('ops.groups.form.subPrice')" :description="t('ops.groups.form.subPriceHint')" />
          <FormInput name="limits.min_username_length" type="number" inputmode="numeric" :label="t('ops.groups.form.minUsername')" :description="t('ops.groups.form.minUsernameHint')" />
          <FormInput name="limits.min_password_length" type="number" inputmode="numeric" :label="t('ops.groups.form.minPassword')" :description="t('ops.groups.form.minPasswordHint')" />
        </div>
        <FormSwitch name="limits.can_create_subresellers" :label="t('ops.groups.form.canCreateSub')" :description="t('ops.groups.form.canCreateSubHint')" />
        <FormSwitch name="limits.allow_change_bouquets" :label="t('ops.groups.form.changeBouquets')" :description="t('ops.groups.form.changeBouquetsHint')" />
        <FormSwitch name="limits.allow_line_restrictions" :label="t('ops.groups.form.lineRestrictions')" :description="t('ops.groups.form.lineRestrictionsHint')" />
        <FormSwitch name="limits.can_view_connection_ips" :label="t('ops.groups.form.viewIps')" :description="t('ops.groups.form.viewIpsHint')" />
      </fieldset>
    </form>
    <template #footer>
      <Button variant="outline" size="lg" @click="open = false">{{ t('common.cancel') }}</Button>
      <Button type="submit" form="group-form" size="lg" :disabled="isSubmitting">{{ group ? t('ops.groups.form.save') : t('ops.groups.form.create') }}</Button>
    </template>
  </ResponsiveDialog>
</template>
