<script setup lang="ts">
import { Lock, Plus, Trash2, TriangleAlert } from '@lucide/vue'
import { useMutation, useQuery, useQueryClient } from '@tanstack/vue-query'
import { computed, reactive, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { toast } from 'vue-sonner'
import { ApiError } from '@/api/client'
import { errorMessage } from '@/api/errors'
import { modulesApi } from '@/api/modules'
import type { ModuleTrustedKey } from '@/api/types'
import QueryError from '@/components/common/QueryError.vue'
import ResponsiveDialog from '@/components/common/ResponsiveDialog.vue'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'
import { Switch } from '@/components/ui/switch'
import { useAuthStore } from '@/stores/auth'
import ReauthFields from './ReauthFields.vue'
import { inputCls } from './words'

/** Safe mode, developer mode and trusted publisher keys. Loosening trust asks for the password again. */
const emit = defineEmits<{ changed: [] }>()
const { t } = useI18n()
const qc = useQueryClient()
const auth = useAuthStore()

const cfg = useQuery({ queryKey: ['modules', 'config'], queryFn: modulesApi.config, meta: { silent: true } })
const keys = ref<ModuleTrustedKey[]>([])
watch(
  () => cfg.data.value,
  (c) => c && (keys.value = c.trusted_keys.map((k) => ({ ...k }))),
  { immediate: true },
)
const keysDirty = computed(() => JSON.stringify(keys.value) !== JSON.stringify(cfg.data.value?.trusted_keys ?? []))

type Body = Parameters<typeof modulesApi.setConfig>[0]
const set = useMutation({
  mutationFn: (b: Body) => modulesApi.setConfig(b),
  meta: { silent: true },
  onSuccess: (c) => {
    qc.setQueryData(['modules', 'config'], c)
    toast.success(t('modules.toast.configSaved'))
    pending.value = null
    emit('changed')
  },
  onError: (e) => {
    const c = e instanceof ApiError ? e.code : ''
    if (pending.value && c === 'invalid_password') errs.password = t('errors.invalid_password')
    else if (pending.value && (c === 'totp_invalid' || c === 'invalid_totp')) errs.code = t('errors.totp_invalid')
    else toast.error(errorMessage(e))
  },
})

// Changes that need the password again wait here until it is typed.
const pending = ref<Body | null>(null)
const password = ref('')
const code = ref('')
const errs = reactive({ password: '', code: '' })
const askOpen = computed({ get: () => pending.value !== null, set: (v) => !v && (pending.value = null) })
function ask(b: Body) {
  password.value = code.value = errs.password = errs.code = ''
  pending.value = b
}
function confirmPending() {
  if (!pending.value) return
  errs.password = errs.code = ''
  set.mutate({ ...pending.value, password: password.value, code: auth.user?.totp_enabled ? code.value.trim() : undefined })
}

function setSafe(on: boolean) {
  set.mutate({ safe_mode: on })
}
function setDev(on: boolean) {
  if (on) ask({ developer_mode: true })
  else set.mutate({ developer_mode: false })
}
function saveKeys() {
  const clean = keys.value.map((k) => ({ name: k.name.trim(), key: k.key.trim() })).filter((k) => k.name || k.key)
  ask({ trusted_keys: clean })
}
</script>

<template>
  <Card>
    <CardHeader>
      <CardTitle>{{ t('modules.system.title') }}</CardTitle>
      <CardDescription>{{ t('modules.system.hint') }}</CardDescription>
    </CardHeader>
    <CardContent>
      <QueryError v-if="cfg.error.value" compact :error="cfg.error.value" @retry="cfg.refetch()" />
      <Skeleton v-else-if="!cfg.data.value" class="h-32" />
      <div v-else class="flex flex-col gap-5 text-sm">
        <div class="flex items-start justify-between gap-4">
          <div>
            <p class="font-medium">{{ t('modules.system.safe') }}</p>
            <p class="text-muted-foreground">{{ t('modules.system.safeHint') }}</p>
            <p v-if="cfg.data.value.safe_mode_env" class="mt-1 flex items-center gap-1.5 font-medium"><Lock class="size-3.5" aria-hidden="true" /> {{ t('modules.system.safeEnv') }}</p>
          </div>
          <Switch
            :model-value="cfg.data.value.safe_mode || cfg.data.value.safe_mode_env"
            :disabled="cfg.data.value.safe_mode_env || set.isPending.value"
            :aria-label="t('modules.system.safe')"
            @update:model-value="setSafe"
          />
        </div>

        <div class="flex items-start justify-between gap-4">
          <div>
            <p class="font-medium">{{ t('modules.system.dev') }}</p>
            <p class="text-muted-foreground">{{ t('modules.system.devHint') }}</p>
          </div>
          <Switch :model-value="cfg.data.value.developer_mode" :disabled="set.isPending.value" :aria-label="t('modules.system.dev')" @update:model-value="setDev" />
        </div>
        <p v-if="cfg.data.value.developer_mode" class="flex gap-2 rounded-lg border border-destructive/40 bg-destructive/10 p-3 font-medium text-destructive" role="alert">
          <TriangleAlert class="mt-0.5 size-5 shrink-0" aria-hidden="true" /> {{ t('modules.system.devWarning') }}
        </p>

        <div class="flex flex-col gap-2">
          <p class="font-medium">{{ t('modules.system.keys') }}</p>
          <p class="text-muted-foreground">{{ t('modules.system.keysHint') }}</p>
          <p v-if="!keys.length" class="text-muted-foreground">{{ t('modules.system.noKeys') }}</p>
          <div v-for="(k, i) in keys" :key="i" class="grid gap-2 sm:grid-cols-[10rem_minmax(0,1fr)_auto]">
            <input v-model="k.name" :aria-label="t('modules.system.keyName')" :placeholder="t('modules.system.keyName')" maxlength="60" :class="inputCls" />
            <input v-model="k.key" :aria-label="t('modules.system.keyValue')" :placeholder="t('modules.system.keyValue')" spellcheck="false" :class="[inputCls, 'font-mono']" />
            <Button variant="outline" size="icon-lg" :aria-label="t('modules.system.removeKey', { name: k.name })" @click="keys.splice(i, 1)"><Trash2 /></Button>
          </div>
          <div class="flex flex-wrap gap-2">
            <Button variant="outline" @click="keys.push({ name: '', key: '' })"><Plus /> {{ t('modules.system.addKey') }}</Button>
            <Button :disabled="!keysDirty || set.isPending.value" @click="saveKeys">{{ t('modules.system.saveKeys') }}</Button>
          </div>
        </div>
      </div>
    </CardContent>
  </Card>

  <ResponsiveDialog v-model:open="askOpen" role="alertdialog" :title="t('modules.system.confirmTitle')" :description="t('modules.system.confirmBody')">
    <form id="modules-reauth" class="flex flex-col gap-4" @submit.prevent="confirmPending">
      <ReauthFields v-model:password="password" v-model:code="code" id-prefix="modules-reauth" :password-error="errs.password" :code-error="errs.code" />
    </form>
    <template #footer>
      <Button variant="outline" size="lg" @click="pending = null">{{ t('common.cancel') }}</Button>
      <Button type="submit" form="modules-reauth" size="lg" :disabled="!password || set.isPending.value">{{ t('modules.system.confirm') }}</Button>
    </template>
  </ResponsiveDialog>
</template>
