<script setup lang="ts">
import { LoaderCircle } from '@lucide/vue'
import { useQueryClient } from '@tanstack/vue-query'
import { ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { toast } from 'vue-sonner'
import { ApiError } from '@/api/client'
import { errorMessage } from '@/api/errors'
import { vodAccountsApi } from '@/api/vodAccounts'
import type { VodAccount, VodPool } from '@/api/types'
import ResponsiveDialog from '@/components/common/ResponsiveDialog.vue'
import { Button } from '@/components/ui/button'
import { Field, FieldLabel } from '@/components/ui/field'
import { Input } from '@/components/ui/input'

/** Adds a login to a provider, or changes the password of one. The panel tests it before saving. */
const props = defineProps<{ pool: VodPool; account?: VodAccount }>()
const open = defineModel<boolean>('open', { default: false })
const { t } = useI18n()
const qc = useQueryClient()
const username = ref('')
const password = ref('')
const failed = ref('')
const force = ref(false) // the test could not finish: the admin may save the login anyway
const busy = ref(false)
watch(open, (o) => {
  if (!o) return
  username.value = props.account?.username ?? ''
  password.value = failed.value = ''
  force.value = false
})
watch([username, password], () => (force.value = false))

async function submit() {
  if (busy.value || !username.value.trim() || !password.value) return
  busy.value = true
  failed.value = ''
  try {
    if (props.account) await vodAccountsApi.updateAccount(props.pool.id, props.account.id, { password: password.value })
    else await vodAccountsApi.addAccount(props.pool.id, { username: username.value.trim(), password: password.value, force: force.value })
    toast.success(t(props.account ? 'tools.vodAccounts.passwordSaved' : 'tools.vodAccounts.accountAdded'))
    open.value = false
    void qc.invalidateQueries({ queryKey: ['vod-accounts'] })
  } catch (e) {
    failed.value = errorMessage(e)
    force.value = !props.account && e instanceof ApiError && ['vod_title_refused', 'vod_blocked', 'vod_unreachable'].includes(e.code)
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <ResponsiveDialog v-model:open="open" class="sm:max-w-md" :title="account ? t('tools.vodAccounts.password', { name: account.username }) : t('tools.vodAccounts.addAccount')" :description="t(account ? 'tools.vodAccounts.passwordText' : 'tools.vodAccounts.addAccountText', { dns: pool.dns })">
    <form :id="`vod-account-${pool.id}`" class="flex flex-col gap-4 pb-2" autocomplete="off" novalidate @submit.prevent="submit">
      <Field v-if="!account">
        <FieldLabel :for="`vod-user-${pool.id}`">{{ t('tools.vodAccounts.username') }}</FieldLabel>
        <Input :id="`vod-user-${pool.id}`" v-model="username" autocomplete="off" autocapitalize="none" spellcheck="false" />
      </Field>
      <Field>
        <FieldLabel :for="`vod-pass-${pool.id}`">{{ t('tools.vodAccounts.passwordLabel') }}</FieldLabel>
        <Input :id="`vod-pass-${pool.id}`" v-model="password" type="text" autocomplete="off" autocapitalize="none" spellcheck="false" />
      </Field>
      <p v-if="failed" role="alert" class="text-sm text-destructive">{{ failed }}</p>
    </form>
    <template #footer>
      <Button variant="outline" size="lg" @click="open = false">{{ t('common.cancel') }}</Button>
      <Button type="submit" :form="`vod-account-${pool.id}`" size="lg" :disabled="busy || !username.trim() || !password">
        <LoaderCircle v-if="busy" class="animate-spin" aria-hidden="true" /> {{ t(busy ? 'tools.vodAccounts.testing' : force ? 'tools.vodAccounts.addAnyway' : 'tools.vodAccounts.testAndSave') }}
      </Button>
    </template>
  </ResponsiveDialog>
</template>
