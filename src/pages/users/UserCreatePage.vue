<script setup lang="ts">
import { ArrowLeft, ArrowRight, Wand2 } from '@lucide/vue'
import { useMutation, useQuery, useQueryClient } from '@tanstack/vue-query'
import { useForm } from 'vee-validate'
import { computed, ref, watch } from 'vue'
import { RouterLink, useRoute } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { toast } from 'vue-sonner'
import { z } from 'zod'
import { groupsApi, usersApi } from '@/api/ops'
import type { Role } from '@/api/types'
import CopyField from '@/components/common/CopyField.vue'
import PageHeader from '@/components/common/PageHeader.vue'
import WizardSteps from '@/components/common/WizardSteps.vue'
import FormInput from '@/components/form/FormInput.vue'
import FormSelect from '@/components/form/FormSelect.vue'
import FormSwitch from '@/components/form/FormSwitch.vue'
import FormTextarea from '@/components/form/FormTextarea.vue'
import { Button } from '@/components/ui/button'
import { LOCALES } from '@/i18n'
import { copyText, groupName, randomLogin, randomPassword } from '@/lib/ops'
import { msg, zodForm } from '@/lib/zod-form'
import { useAuthStore } from '@/stores/auth'
import { useEditorGuard } from '@/pages/content/shared/lib'

/** New admin, reseller or sub-reseller. ?role= comes from the list that linked here. */
const route = useRoute()
const { t, locale } = useI18n()
const auth = useAuthStore()
// Resellers only create sub-resellers (role reseller).
const role = computed<Role>(() => (auth.role === 'admin' && route.query.role === 'admin' ? 'admin' : 'reseller'))
const backTo = computed(() => (role.value === 'admin' ? '/security/admins' : auth.role === 'reseller' ? '/sub-resellers' : '/resellers'))
const qc = useQueryClient()
const isAdmin = computed(() => auth.role === 'admin')
const NONE = 'none'

// Resellers cannot list groups; their sub-resellers go into the reseller's own group.
const groups = useQuery({
  queryKey: ['ops', 'groups', 'all'],
  queryFn: () => groupsApi.list({ per_page: 200 }),
  enabled: isAdmin,
  meta: { silent: true },
})
const groupOptions = computed(() =>
  (groups.data.value?.data ?? []).filter((g) => g.role === role.value).map((g) => ({ value: String(g.id), label: groupName(g.name) })),
)
const parents = useQuery({
  queryKey: ['ops', 'users', 'reseller', 'parents'],
  queryFn: () => usersApi.list({ role: 'reseller', per_page: 200, sort: 'username' }),
  enabled: computed(() => isAdmin.value && role.value === 'reseller'),
  meta: { silent: true },
})
const parentOptions = computed(() => [
  { value: NONE, label: t('ops.users.form.noParent') },
  ...(parents.data.value?.data ?? []).map((u) => ({ value: String(u.id), label: u.username })),
])

const schema = z.object({
  username: z.string().min(3, msg('validation.minLength', { min: 3 })).regex(/^[\w.@-]+$/, 'validation.username'),
  password: z.string().min(10, msg('validation.minLength', { min: 10 })),
  email: z.union([z.literal(''), z.email('validation.email')]).optional(),
  group_id: isAdmin.value ? z.string('validation.required').min(1, 'validation.required') : z.string().optional(),
  parent_id: z.string().optional(),
  locale: z.enum(['en', 'pt-BR', 'es']),
  notes: z.string().optional(),
  enabled: z.boolean(),
  panel_login: z.boolean(),
})

const initial = () => ({
  username: '',
  password: randomPassword(12),
  email: '',
  group_id: undefined as string | undefined,
  parent_id: NONE,
  locale: locale.value as 'en' | 'pt-BR' | 'es',
  notes: '',
  enabled: true,
  panel_login: true,
})
const { handleSubmit, setFieldValue, resetForm, validateField, values, isSubmitting, meta } = useForm({ validationSchema: zodForm(schema), initialValues: initial() })

// One group: pick it once the groups arrive. A reset keeps the form clean, so no leave prompt.
watch(
  () => groupOptions.value,
  (g) => !meta.value.dirty && g.length === 1 && resetForm({ values: { ...initial(), group_id: g[0]?.value } }),
  { immediate: true },
)
const dirty = computed(() => meta.value.dirty)

const create = useMutation({
  mutationFn: usersApi.create,
  onSuccess: (u, body) => {
    toast.success(t('ops.users.toast.created', { name: u.username }))
    void qc.invalidateQueries({ queryKey: ['ops', 'users'] })
    // The exact login that was saved, shown once on the result step.
    done.value = { id: u.id, username: u.username, password: body.password }
    resetForm({ values: { ...initial(), group_id: values.group_id } })
    step.value = 3
  },
})

const submit = handleSubmit((v) =>
  create.mutateAsync({
    username: v.username,
    password: v.password,
    email: v.email || null,
    role: role.value,
    group_id: Number(v.group_id ?? auth.user?.group.id),
    parent_id: v.parent_id && v.parent_id !== NONE ? Number(v.parent_id) : undefined,
    locale: v.locale,
    notes: v.notes ?? '',
    enabled: v.enabled,
    panel_login: isAdmin.value && role.value === 'reseller' ? v.panel_login : true,
  }),
)

// Wizard: login, access, review, result. Next checks only the fields of the current step.
const STEPS = ['login', 'access', 'review', 'result'] as const
const FIELDS: string[][] = [['username', 'password', 'email'], ['group_id', 'parent_id', 'locale', 'notes', 'enabled', 'panel_login'], []]
const step = ref(0)
const done = ref<{ id: number; username: string; password: string } | null>(null)
async function next() {
  const results = await Promise.all((FIELDS[step.value] ?? []).map((n) => validateField(n as never)))
  if (results.every((r) => r.valid)) step.value++
}
function another() {
  done.value = null
  step.value = 0
}
async function copyDone() {
  if (!done.value) return
  await copyText(`${t('ops.users.form.username')}: ${done.value.username}\n${t('ops.users.form.password')}: ${done.value.password}`)
  toast.success(t('toast.copied'))
}
const label = (opts: { value: string; label: string }[], v: unknown) => opts.find((o) => o.value === v)?.label ?? '-'
const review = computed<[string, string][]>(() => [
  [t('ops.users.form.username'), values.username ?? ''],
  [t('ops.users.form.email'), values.email || '-'],
  ...(isAdmin.value ? [[t(role.value === 'admin' ? 'ops.users.form.role' : 'ops.users.form.group'), label(groupOptions.value, values.group_id)] as [string, string]] : []),
  ...(isAdmin.value && role.value === 'reseller' ? [[t('ops.users.form.parent'), label(parentOptions.value, values.parent_id)] as [string, string]] : []),
  [t('ops.users.form.locale'), LOCALES.find((l) => l.code === values.locale)?.label ?? '-'],
  [t('ops.users.form.enabled'), t(values.enabled ? 'ops.common.yes' : 'ops.common.no')],
])
useEditorGuard(dirty, () => (step.value === 2 && !isSubmitting.value ? submit() : step.value < 2 && next()))
</script>

<template>
  <RouterLink :to="backTo" class="mb-3 inline-flex items-center gap-1.5 rounded-md text-sm text-muted-foreground hover:text-foreground"><ArrowLeft class="size-4" aria-hidden="true" /> {{ t('ops.users.detail.back') }}</RouterLink>
  <PageHeader :title="t(`ops.users.form.createTitle.${role}`)" :description="t('ops.users.form.createDescription')" />
  <WizardSteps :steps="STEPS.map((s) => t(`ops.users.wizard.${s}`))" :current="step" :locked="step === 3" :label="t('ops.wizard.steps')" @go="(i) => (step = i)" />

  <form class="flex max-w-xl flex-col gap-4 rounded-xl border bg-card p-4 sm:p-6" @submit.prevent="step === 2 ? submit() : next()">
    <!-- v-show, not v-if: hidden steps keep their fields, values and rules. -->
    <div v-show="step === 0" class="flex flex-col gap-4">
      <div class="flex items-end gap-2">
        <div class="min-w-0 flex-1">
          <FormInput name="username" :label="t('ops.users.form.username')" autocomplete="off" plain autofocus />
        </div>
        <Button type="button" variant="outline" class="mb-[1.6rem] h-11 md:h-9" :aria-label="t('ops.users.wizard.usernameGen')" @click="setFieldValue('username', randomLogin())">
          <Wand2 /> {{ t('ops.users.form.generate') }}
        </Button>
      </div>
      <div class="flex items-end gap-2">
        <div class="min-w-0 flex-1">
          <FormInput name="password" :label="t('ops.users.form.password')" :description="t('ops.users.form.passwordHint')" autocomplete="new-password" plain />
        </div>
        <Button type="button" variant="outline" class="mb-[1.6rem] h-11 md:h-9" @click="setFieldValue('password', randomPassword(12))">
          <Wand2 /> {{ t('ops.users.form.generate') }}
        </Button>
      </div>
      <FormInput name="email" type="email" inputmode="email" autocomplete="off" plain :label="t('ops.users.form.email')" :description="t('ops.users.form.emailHint')" />
    </div>
    <div v-show="step === 1" class="flex flex-col gap-4">
      <FormSelect v-if="isAdmin" name="group_id" :label="t(role === 'admin' ? 'ops.users.form.role' : 'ops.users.form.group')" :description="t(role === 'admin' ? 'ops.users.form.roleHint' : 'ops.users.form.groupHint')" :options="groupOptions" :loading="groups.isPending.value" />
      <FormSelect v-if="isAdmin && role === 'reseller'" name="parent_id" :label="t('ops.users.form.parent')" :description="t('ops.users.form.parentHint')" :options="parentOptions" :loading="parents.isPending.value" />
      <FormSelect name="locale" :label="t('ops.users.form.locale')" :options="LOCALES.map((l) => ({ value: l.code, label: l.label }))" />
      <FormTextarea name="notes" :rows="2" :label="t('ops.users.form.notes')" :description="t('ops.users.form.notesHint')" />
      <FormSwitch name="enabled" :label="t('ops.users.form.enabled')" :description="t('ops.users.form.enabledHint')" />
      <FormSwitch v-if="isAdmin && role === 'reseller'" name="panel_login" :label="t('ops.users.form.panelLogin')" :description="t('ops.users.form.panelLoginHint')" />
    </div>
    <div v-if="step === 2" class="flex flex-col gap-3">
      <p class="text-sm text-muted-foreground">{{ t('ops.wizard.review') }}</p>
      <dl class="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-2 text-sm">
        <template v-for="[k, v] in review" :key="k">
          <dt class="text-muted-foreground">{{ k }}</dt>
          <dd class="font-medium break-words">{{ v }}</dd>
        </template>
      </dl>
    </div>
    <div v-if="step === 3 && done" class="flex flex-col gap-3">
      <p class="text-sm">{{ t('ops.users.form.doneBody') }}</p>
      <CopyField :label="t('ops.users.form.username')" :value="done.username" mono />
      <CopyField :label="t('ops.users.form.password')" :value="done.password" mono />
    </div>

    <div class="flex flex-wrap justify-end gap-2 border-t pt-4">
      <template v-if="step === 3 && done">
        <Button type="button" variant="outline" size="lg" class="mr-auto" @click="copyDone">{{ t('ops.common.copyAll') }}</Button>
        <Button type="button" variant="outline" size="lg" @click="another">{{ t('ops.users.wizard.another') }}</Button>
        <Button as-child size="lg"><RouterLink :to="{ name: 'userDetail', params: { id: done.id } }">{{ t(`ops.users.wizard.open.${role}`) }}</RouterLink></Button>
      </template>
      <template v-else>
        <Button v-if="step > 0" type="button" variant="outline" size="lg" class="mr-auto" @click="step--"><ArrowLeft /> {{ t('common.back') }}</Button>
        <Button v-if="step < 2" type="submit" size="lg">{{ t('common.next') }} <ArrowRight /></Button>
        <Button v-else type="submit" size="lg" :disabled="isSubmitting">{{ isSubmitting ? t('ops.users.form.creating') : t('ops.users.form.create') }}</Button>
      </template>
    </div>
  </form>
</template>
