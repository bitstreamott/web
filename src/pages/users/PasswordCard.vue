<script setup lang="ts">
import { Wand2 } from '@lucide/vue'
import { useMutation } from '@tanstack/vue-query'
import { useForm } from 'vee-validate'
import { useI18n } from 'vue-i18n'
import { toast } from 'vue-sonner'
import { z } from 'zod'
import { usersApi } from '@/api/ops'
import type { PanelUser } from '@/api/types'
import FormInput from '@/components/form/FormInput.vue'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { randomPassword } from '@/lib/ops'
import { msg, zodForm } from '@/lib/zod-form'

const props = defineProps<{ user: PanelUser }>()
const { t } = useI18n()
const { handleSubmit, setFieldValue, resetForm, isSubmitting } = useForm({
  validationSchema: zodForm(z.object({ password: z.string().min(10, msg('validation.minLength', { min: 10 })) })),
  initialValues: { password: '' },
})
const save = useMutation({
  mutationFn: (password: string) => usersApi.update(props.user.id, { password }),
  onSuccess: () => {
    toast.success(t('ops.users.toast.passwordSet', { name: props.user.username }))
    resetForm()
  },
})
const submit = handleSubmit((v) => save.mutateAsync(v.password))
</script>

<template>
  <Card>
    <CardHeader>
      <CardTitle>{{ t('ops.users.detail.password') }}</CardTitle>
      <CardDescription>{{ t('ops.users.detail.passwordHint') }}</CardDescription>
    </CardHeader>
    <CardContent>
      <form class="flex flex-col gap-4" @submit.prevent="submit">
        <div class="flex items-end gap-2">
          <div class="min-w-0 flex-1">
            <FormInput name="password" :label="t('ops.users.detail.newPassword')" :description="t('ops.users.form.passwordHint')" autocomplete="new-password" plain />
          </div>
          <Button type="button" variant="outline" class="mb-[1.6rem] h-11 md:h-9" @click="setFieldValue('password', randomPassword(12))">
            <Wand2 /> {{ t('ops.users.form.generate') }}
          </Button>
        </div>
        <div class="flex justify-end">
          <Button type="submit" variant="outline" size="lg" class="h-11 w-full sm:w-auto md:h-9" :disabled="isSubmitting">{{ t('ops.users.detail.setPassword') }}</Button>
        </div>
      </form>
    </CardContent>
  </Card>
</template>
