<script setup lang="ts">
import { useMutation, useQuery, useQueryClient } from '@tanstack/vue-query'
import { useForm } from 'vee-validate'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { RouterLink } from 'vue-router'
import { toast } from 'vue-sonner'
import { z } from 'zod'
import { groupsApi, usersApi } from '@/api/ops'
import type { PanelUser } from '@/api/types'
import FormInput from '@/components/form/FormInput.vue'
import FormSelect from '@/components/form/FormSelect.vue'
import FormSwitch from '@/components/form/FormSwitch.vue'
import FormTextarea from '@/components/form/FormTextarea.vue'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { LOCALES } from '@/i18n'
import { msg, zodForm } from '@/lib/zod-form'
import { useAuthStore } from '@/stores/auth'
import { groupName } from '@/lib/ops'

const props = defineProps<{ user: PanelUser }>()
const { t } = useI18n()
const qc = useQueryClient()
const auth = useAuthStore()
const isAdmin = computed(() => auth.role === 'admin')
const isSelf = computed(() => auth.user?.id === props.user.id)
const accountPath = computed(() => (auth.role === 'reseller' ? '/account' : '/profile'))
const NONE = 'none'

const groups = useQuery({
  queryKey: ['ops', 'groups', 'all'],
  queryFn: () => groupsApi.list({ per_page: 200 }),
  enabled: isAdmin,
  meta: { silent: true },
})
const groupOptions = computed(() =>
  (groups.data.value?.data ?? []).filter((g) => g.role === props.user.role).map((g) => ({ value: String(g.id), label: groupName(g.name) })),
)
const parents = useQuery({
  queryKey: ['ops', 'users', 'reseller', 'parents'],
  queryFn: () => usersApi.list({ role: 'reseller', per_page: 200, sort: 'username' }),
  enabled: computed(() => isAdmin.value && props.user.role === 'reseller'),
  meta: { silent: true },
})
const parentOptions = computed(() => [
  { value: NONE, label: t('ops.users.form.noParent') },
  ...(parents.data.value?.data ?? []).filter((u) => u.id !== props.user.id).map((u) => ({ value: String(u.id), label: u.username })),
])

const schema = z.object({
  username: z.string().min(3, msg('validation.minLength', { min: 3 })).regex(/^[\w.@-]+$/, 'validation.username'),
  email: z.union([z.literal(''), z.email('validation.email')]).optional(),
  group_id: z.string().optional(),
  parent_id: z.string().optional(),
  locale: z.enum(['en', 'pt-BR', 'es']),
  notes: z.string().optional(),
  enabled: z.boolean(),
  panel_login: z.boolean(),
})
const { handleSubmit, isSubmitting, meta, resetForm, values } = useForm({
  validationSchema: zodForm(schema),
  initialValues: {
    username: props.user.username,
    email: props.user.email ?? '',
    group_id: String(props.user.group_id),
    parent_id: props.user.parent_id ? String(props.user.parent_id) : NONE,
    locale: props.user.locale ?? 'en',
    notes: props.user.notes ?? '',
    enabled: props.user.enabled,
    panel_login: props.user.panel_login ?? true,
  },
})

const save = useMutation({
  mutationFn: (body: Parameters<typeof usersApi.update>[1]) => usersApi.update(props.user.id, body),
  onSuccess: (u) => {
    toast.success(t('ops.users.toast.saved', { name: u.username }))
    qc.setQueryData(['ops', 'user', u.id], u)
    void qc.invalidateQueries({ queryKey: ['ops', 'users'] })
    resetForm({ values: { ...values } })
  },
})
const submit = handleSubmit((v) =>
  // Own account: the server takes only the language here (and notes from admins). Username, email
  // and password go through My account with the current password, role and status cannot change.
  save.mutateAsync(
    isSelf.value
      ? { locale: v.locale, ...(isAdmin.value ? { notes: v.notes ?? '' } : {}) }
      : {
          username: v.username,
          email: v.email || null,
          locale: v.locale,
          notes: v.notes ?? '',
          enabled: v.enabled,
          ...(isAdmin.value && props.user.role === 'reseller' ? { panel_login: v.panel_login } : {}),
          ...(isAdmin.value ? { group_id: Number(v.group_id) } : {}),
          ...(isAdmin.value && props.user.role === 'reseller' ? { parent_id: v.parent_id && v.parent_id !== NONE ? Number(v.parent_id) : null } : {}),
        },
  ),
)
</script>

<template>
  <Card>
    <CardHeader>
      <CardTitle>{{ t('ops.users.detail.account') }}</CardTitle>
      <CardDescription>{{ t('ops.users.detail.accountHint') }}</CardDescription>
    </CardHeader>
    <CardContent>
      <form class="flex flex-col gap-4" @submit.prevent="submit">
        <p v-if="isSelf" class="rounded-lg border bg-muted/40 p-3 text-sm">
          {{ t('ops.users.detail.selfHint') }}
          <RouterLink :to="accountPath" class="font-medium text-primary underline-offset-4 hover:underline">{{ t('ops.users.detail.openAccount') }}</RouterLink>
        </p>
        <template v-else>
          <FormInput name="username" :label="t('ops.users.form.username')" autocomplete="off" plain />
          <FormInput name="email" type="email" inputmode="email" autocomplete="off" plain :label="t('ops.users.form.email')" :description="t('ops.users.form.emailHint')" />
        </template>
        <FormSelect v-if="isAdmin && !isSelf" name="group_id" :label="t(user.role === 'admin' ? 'ops.users.form.role' : 'ops.users.form.group')" :description="t(user.role === 'admin' ? 'ops.users.form.roleHint' : 'ops.users.form.groupHint')" :options="groupOptions" :loading="groups.isPending.value" />
        <FormSelect v-if="isAdmin && !isSelf && user.role === 'reseller'" name="parent_id" :label="t('ops.users.form.parent')" :description="t('ops.users.form.parentHint')" :options="parentOptions" :loading="parents.isPending.value" />
        <FormSelect name="locale" :label="t('ops.users.form.locale')" :options="LOCALES.map((l) => ({ value: l.code, label: l.label }))" />
        <FormTextarea v-if="!isSelf || isAdmin" name="notes" :rows="3" :label="t('ops.users.form.notes')" :description="t('ops.users.form.notesHint')" />
        <FormSwitch v-if="!isSelf" name="enabled" :label="t('ops.users.form.enabled')" :description="t('ops.users.form.enabledHint')" />
        <FormSwitch v-if="isAdmin && user.role === 'reseller'" name="panel_login" :label="t('ops.users.form.panelLogin')" :description="t('ops.users.form.panelLoginHint')" />
        <div class="flex justify-end">
          <Button type="submit" size="lg" class="h-11 w-full sm:w-auto md:h-9" :disabled="isSubmitting || !meta.dirty">{{ t('ops.users.detail.save') }}</Button>
        </div>
      </form>
    </CardContent>
  </Card>
</template>
