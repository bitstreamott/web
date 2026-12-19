<script setup lang="ts">
import { useMutation, useQuery, useQueryClient } from '@tanstack/vue-query'
import { computed, reactive, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { toast } from 'vue-sonner'
import { ApiError } from '@/api/client'
import { errorMessage, toastError } from '@/api/errors'
import { securityApi, settingsApi } from '@/api/ops'
import ResponsiveDialog from '@/components/common/ResponsiveDialog.vue'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from '@/components/ui/card'
import QueryError from '@/components/common/QueryError.vue'
import { Skeleton } from '@/components/ui/skeleton'
import { Switch } from '@/components/ui/switch'
import ReauthFields from '@/pages/modules/ReauthFields.vue'
import { useAuthStore } from '@/stores/auth'

/**
 * Tailscale on the panel server: install it and connect it from here (owner,
 * password and 2FA; bs-setupd does the root work), then limit admins to it
 * (security.admin_tailscale_only). Resellers, API keys, the legacy XUI API
 * and the client API keep using the public domain. Over Tailscale the panel
 * opens without the access code.
 */
const { t } = useI18n()
const auth = useAuthStore()
const qc = useQueryClient()
const st = useQuery({
  queryKey: ['security', 'tailscale'],
  queryFn: securityApi.tailscale,
  // While installing or waiting for the login approval, look again every few seconds.
  refetchInterval: (q) => (q.state.data?.installing || (q.state.data?.installed && !q.state.data.connected) ? 4000 : false),
})
const s = computed(() => st.data.value)
const isOwner = computed(() => auth.isOwner)
const canWrite = computed(() => auth.can('settings:write'))

const toggle = useMutation({
  mutationFn: (on: boolean) => settingsApi.update('security', { admin_tailscale_only: on }),
  meta: { silent: true },
  onSuccess: (_d, on) => {
    toast.success(on ? t('tailscale.turnedOn') : t('tailscale.turnedOff'))
    void qc.invalidateQueries({ queryKey: ['security', 'tailscale'] })
  },
  onError: toastError,
})
// Turning it on from outside the tailnet would lock this admin out; the server refuses it too.
const blocked = computed(() => !s.value?.admin_only && !s.value?.you_on_tailscale)

// --- install / connect, confirmed with password and 2FA ---
type Act = 'install' | 'login'
const pending = ref<Act | null>(null)
const open = computed({ get: () => pending.value !== null, set: (v) => !v && (pending.value = null) })
const password = ref('')
const code = ref('')
const errs = reactive({ password: '', code: '', form: '' })
function ask(a: Act) {
  password.value = code.value = ''
  errs.password = errs.code = errs.form = ''
  pending.value = a
}
const authUrl = ref('')
const run = useMutation({
  mutationFn: (a: Act) => securityApi.tailscaleAction(a, { password: password.value, totp_code: code.value.trim() }),
  meta: { silent: true },
  onSuccess: (r, a) => {
    pending.value = null
    if (a === 'login' && r.auth_url) authUrl.value = r.auth_url
    toast.success(a === 'install' ? t('tailscale.installStarted') : r.auth_url ? t('tailscale.linkReady') : t('tailscale.connected'))
    void qc.invalidateQueries({ queryKey: ['security', 'tailscale'] })
  },
  onError: (e) => {
    const c = e instanceof ApiError ? e.code : ''
    if (c === 'invalid_password') errs.password = t('errors.invalid_password')
    else if (c === 'totp_invalid' || c === 'invalid_totp') errs.code = t('errors.totp_invalid')
    else if (c === 'totp_required') errs.form = t('dbsec.need2fa')
    else errs.form = errorMessage(e)
  },
})
const link = computed(() => authUrl.value || s.value?.auth_url || '')
</script>

<template>
  <QueryError v-if="st.isError.value && !s" :error="st.error.value" @retry="st.refetch()" />
  <div v-else-if="!s" class="flex flex-col gap-6" role="status" :aria-label="t('common.loading')">
    <Card v-for="i in 2" :key="i">
      <CardHeader class="gap-2">
        <Skeleton class="h-5 w-40" />
        <Skeleton class="h-4 w-full max-w-md" />
      </CardHeader>
      <CardContent class="flex flex-col gap-2">
        <Skeleton class="h-4 w-3/4" />
        <Skeleton class="h-4 w-1/2" />
        <Skeleton class="h-9 w-36" />
      </CardContent>
    </Card>
  </div>
  <div v-else class="flex flex-col gap-6">
    <Card>
      <CardHeader>
        <CardTitle class="flex items-center gap-2">
          Tailscale
          <Badge v-if="s" :variant="s.connected ? 'default' : 'secondary'">{{
            s.connected ? t('tailscale.connected') : s.installing ? t('tailscale.installing') : s.installed ? t('tailscale.notConnected') : t('tailscale.notInstalled')
          }}</Badge>
        </CardTitle>
        <CardDescription>{{ t('tailscale.subtitle') }}</CardDescription>
      </CardHeader>
      <CardContent v-if="s" class="flex flex-col gap-3 text-sm">
        <template v-if="s.connected">
          <p>{{ t('tailscale.openBy') }}</p>
          <ul class="flex flex-col gap-1">
            <li v-for="u in s.panel_urls" :key="u"><a :href="u" class="font-mono underline">{{ u }}</a></li>
          </ul>
          <p class="text-muted-foreground">{{ s.you_on_tailscale ? t('tailscale.youOn') : t('tailscale.youOff') }}</p>
        </template>
        <template v-else-if="s.installing">
          <p>{{ t('tailscale.installingHint') }}</p>
        </template>
        <template v-else-if="s.installed">
          <p>{{ t('tailscale.connectHint') }}</p>
          <p v-if="link">
            <a :href="link" target="_blank" rel="noopener" class="font-medium underline">{{ t('tailscale.openLink') }}</a>
            <span class="block text-muted-foreground">{{ t('tailscale.linkHint') }}</span>
          </p>
        </template>
        <template v-else>
          <p>{{ s.helper ? t('tailscale.installHint') : t('tailscale.noHelper') }}</p>
          <p v-if="s.install_error" class="text-destructive">{{ s.install_error }}</p>
        </template>
      </CardContent>
      <CardFooter v-if="s && !s.connected && s.helper && isOwner" class="flex flex-wrap gap-2">
        <Button v-if="!s.installed" :disabled="s.installing" @click="ask('install')">{{ t('tailscale.install') }}</Button>
        <Button v-else @click="ask('login')">{{ link ? t('tailscale.newLink') : t('tailscale.connect') }}</Button>
      </CardFooter>
      <CardFooter v-else-if="s && !s.connected && !isOwner">
        <p class="text-sm text-muted-foreground">{{ t('tailscale.ownerOnly') }}</p>
      </CardFooter>
    </Card>

    <Card>
      <CardHeader>
        <CardTitle>{{ t('tailscale.adminOnly') }}</CardTitle>
        <CardDescription>{{ t('tailscale.adminOnlyHint') }}</CardDescription>
      </CardHeader>
      <CardContent v-if="s" class="flex flex-col gap-3 text-sm">
        <label class="flex items-center gap-3">
          <Switch
            :model-value="s.admin_only"
            :disabled="!canWrite || toggle.isPending.value || blocked"
            @update:model-value="(v: boolean) => toggle.mutate(v)"
          />
          <span>{{ s.admin_only ? t('tailscale.on') : t('tailscale.off') }}</span>
        </label>
        <p v-if="blocked" class="text-warning">{{ t('tailscale.needTailnet') }}</p>
        <p class="text-muted-foreground">{{ t('tailscale.recover') }}</p>
        <pre class="w-fit rounded-md bg-muted px-3 py-2 font-mono text-xs">bs-access tailscale off</pre>
      </CardContent>
    </Card>
  </div>

  <ResponsiveDialog
    v-model:open="open"
    role="alertdialog"
    :title="pending === 'install' ? t('tailscale.install') : t('tailscale.connect')"
    :description="t('dbsec.confirm.body')"
  >
    <form id="ts-confirm" class="flex flex-col gap-4" @submit.prevent="pending && run.mutate(pending)">
      <ReauthFields v-model:password="password" v-model:code="code" id-prefix="ts" :password-error="errs.password" :code-error="errs.code" />
      <p v-if="errs.form" class="text-sm font-medium text-destructive" aria-live="assertive">{{ errs.form }}</p>
    </form>
    <template #footer>
      <Button variant="outline" size="lg" @click="pending = null">{{ t('common.cancel') }}</Button>
      <Button type="submit" form="ts-confirm" size="lg" :disabled="!password || !code.trim() || run.isPending.value">{{ t('dbsec.confirm.go') }}</Button>
    </template>
  </ResponsiveDialog>
</template>
