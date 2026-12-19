<script setup lang="ts">
import { useMutation } from '@tanstack/vue-query'
import { useForm } from 'vee-validate'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { toast } from 'vue-sonner'
import { z } from 'zod'
import { ApiError } from '@/api/client'
import { toastError } from '@/api/errors'
import { accountApi } from '@/api/ops'
import FormInput from '@/components/form/FormInput.vue'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from '@/components/ui/card'
import { msg, zodForm } from '@/lib/zod-form'

const { t } = useI18n()
const emit = defineEmits<{ done: [] }>()
const form = useForm({
  initialValues: { current: '', next: '', repeat: '' },
  validationSchema: zodForm(
    z
      .object({ current: z.string().min(1, 'validation.required'), next: z.string().min(10, msg('validation.minLength', { min: 10 })), repeat: z.string() })
      .refine((v) => v.next === v.repeat, { path: ['repeat'], message: 'validation.passwordsMatch' }),
  ),
})

// Rough strength: length plus character variety. Only a hint, the server decides.
const strength = computed(() => {
  const p = form.values.next ?? ''
  if (!p) return 0
  const variety = [/[a-z]/, /[A-Z]/, /\d/, /[^\w]/].filter((r) => r.test(p)).length
  return Math.min(3, (p.length >= 10 ? 1 : 0) + (p.length >= 14 ? 1 : 0) + (variety >= 3 ? 1 : 0))
})
const strengthCls = ['bg-muted', 'bg-destructive', 'bg-warning', 'bg-success']

const save = useMutation({
  mutationFn: accountApi.changePassword,
  meta: { silent: true },
  onSuccess: () => {
    form.resetForm()
    toast.success(t('ops.profile.password.changed'))
    emit('done')
  },
  onError: (e) => {
    const fields = e instanceof ApiError ? ((e.details as { fields?: Record<string, string> } | undefined)?.fields ?? {}) : {}
    if (fields.current_password || (e instanceof ApiError && e.status === 401)) form.setFieldError('current', 'ops.profile.password.wrongCurrent')
    else if (fields.new_password) form.setFieldError('next', 'validation.invalid')
    else toastError(e)
  },
})
const submit = form.handleSubmit((v) => save.mutate({ current_password: v.current, new_password: v.next }))
</script>

<template>
  <Card>
    <form novalidate class="flex flex-col gap-4" @submit.prevent="submit">
      <CardHeader>
        <CardTitle>{{ t('ops.profile.password.title') }}</CardTitle>
        <CardDescription>{{ t('ops.profile.password.subtitle') }}</CardDescription>
      </CardHeader>
      <CardContent class="grid gap-5 sm:grid-cols-2">
        <FormInput class="sm:col-span-2" name="current" type="password" autocomplete="current-password" :label="t('ops.profile.password.current')" />
        <div class="flex flex-col gap-2">
          <FormInput name="next" type="password" autocomplete="new-password" :label="t('ops.profile.password.new')" :description="t('ops.profile.password.newHint')" />
          <div v-if="form.values.next" class="flex items-center gap-2" aria-live="polite">
            <div class="flex flex-1 gap-1" aria-hidden="true">
              <span v-for="i in 3" :key="i" :class="['h-1 flex-1 rounded-full', i <= strength ? strengthCls[strength] : 'bg-muted']" />
            </div>
            <span class="text-xs text-muted-foreground">{{ t(`ops.profile.password.strength.${strength}`) }}</span>
          </div>
        </div>
        <FormInput name="repeat" type="password" autocomplete="new-password" :label="t('ops.profile.password.repeat')" />
      </CardContent>
      <CardFooter class="mt-1 justify-end">
        <Button type="submit" class="h-10 w-full sm:h-8 sm:w-auto" :disabled="save.isPending.value">{{ t('ops.profile.password.save') }}</Button>
      </CardFooter>
    </form>
  </Card>
</template>
