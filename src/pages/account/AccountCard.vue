<script setup lang="ts">
import { useMutation } from '@tanstack/vue-query'
import { useForm } from 'vee-validate'
import { useI18n } from 'vue-i18n'
import { toast } from 'vue-sonner'
import { z } from 'zod'
import { authApi } from '@/api/auth'
import FormInput from '@/components/form/FormInput.vue'
import FormSelect from '@/components/form/FormSelect.vue'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from '@/components/ui/card'
import { LOCALES, setLocale } from '@/i18n'
import { groupName } from '@/lib/ops'
import { zodForm } from '@/lib/zod-form'
import { useAuthStore } from '@/stores/auth'

const { t } = useI18n()
const auth = useAuthStore()
const form = useForm({
  initialValues: { email: auth.user?.email ?? '', locale: auth.user?.locale ?? 'en' },
  validationSchema: zodForm(z.object({ email: z.union([z.literal(''), z.email('validation.email')]), locale: z.enum(['en', 'pt-BR', 'es']) })),
})
const save = useMutation({
  mutationFn: authApi.updateMe,
  onSuccess: (u) => {
    auth.user = u
    setLocale(u.locale)
    form.resetForm({ values: { email: u.email ?? '', locale: u.locale } })
    toast.success(t('ops.common.saved'))
  },
})
const submit = form.handleSubmit((v) => save.mutate({ email: v.email || null, locale: v.locale }))
</script>

<template>
  <Card>
    <form novalidate class="flex flex-col gap-4" @submit.prevent="submit">
      <CardHeader>
        <CardTitle>{{ t('ops.profile.account.title') }}</CardTitle>
        <CardDescription>{{ t('ops.profile.account.subtitle') }}</CardDescription>
      </CardHeader>
      <CardContent class="flex flex-col gap-5">
        <dl class="grid grid-cols-2 gap-4 text-sm sm:grid-cols-3">
          <div>
            <dt class="text-xs text-muted-foreground">{{ t('ops.profile.account.username') }}</dt>
            <dd class="font-medium">{{ auth.user?.username }}</dd>
          </div>
          <div>
            <dt class="text-xs text-muted-foreground">{{ t('ops.profile.account.role') }}</dt>
            <dd class="font-medium">{{ t(`roles.${auth.user?.role ?? 'admin'}`) }}</dd>
          </div>
          <div>
            <dt class="text-xs text-muted-foreground">{{ t('ops.profile.account.group') }}</dt>
            <dd class="font-medium">{{ groupName(auth.user?.group.name ?? '') }}</dd>
          </div>
        </dl>
        <div class="grid gap-5 sm:grid-cols-2">
          <FormInput name="email" type="email" inputmode="email" autocomplete="email" :label="t('ops.profile.account.email')" :description="t('ops.profile.account.emailHint')" plain />
          <FormSelect name="locale" :label="t('ops.profile.account.language')" :options="LOCALES.map((l) => ({ value: l.code, label: l.label }))" />
        </div>
      </CardContent>
      <CardFooter class="mt-1 justify-end">
        <Button type="submit" class="h-10 w-full sm:h-8 sm:w-auto" :disabled="save.isPending.value || !form.meta.value.dirty">{{ t('ops.common.saveChanges') }}</Button>
      </CardFooter>
    </form>
  </Card>
</template>
