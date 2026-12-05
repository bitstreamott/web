<script setup lang="ts">
import { Power, RotateCcw, TriangleAlert } from '@lucide/vue'
import { useMutation, useQuery, useQueryClient } from '@tanstack/vue-query'
import { computed, reactive, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { toast } from 'vue-sonner'
import { ApiError } from '@/api/client'
import { errorMessage } from '@/api/errors'
import { nodesApi } from '@/api/content'
import { hostApi } from '@/api/ops'
import PageHeader from '@/components/common/PageHeader.vue'
import QueryError from '@/components/common/QueryError.vue'
import ResponsiveDialog from '@/components/common/ResponsiveDialog.vue'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'
import ReauthFields from '@/pages/modules/ReauthFields.vue'
import { inputCls } from '@/pages/modules/words'
import { useFormat } from '@/composables/useFormat'
import { useAuthStore } from '@/stores/auth'

/** Owner only: restart a Bitstream service of the panel server, or the whole machine. */
const { t, te } = useI18n()
const auth = useAuthStore()
const fmt = useFormat()
const qc = useQueryClient()
const isOwner = computed(() => auth.user?.group.builtin === 'owner')
// systemd prints "Sat 2026-12-05 18:21:37 UTC".
const since = (v = '') => {
  const m = /(\d{4}-\d{2}-\d{2}) (\d{2}:\d{2}:\d{2}) UTC/.exec(v)
  return m ? t('host.since', { when: fmt.relative(`${m[1]}T${m[2]}Z`) }) : v
}
const has2fa = computed(() => auth.user?.totp_enabled ?? false)
const q = useQuery({ queryKey: ['host', 'services'], queryFn: hostApi.services, enabled: isOwner, refetchInterval: 15000 })
const nodes = useQuery({ queryKey: ['nodes', 'all'], queryFn: nodesApi.all, enabled: isOwner, refetchInterval: 15000 })

const WORD = 'REBOOT'
type Pending =
  | { kind: 'service'; name: string }
  | { kind: 'reboot' }
  | { kind: 'nodeRestart'; id: number; name: string }
  | { kind: 'nodeReboot'; id: number; name: string }
const needsWord = (p: Pending | null) => p?.kind === 'reboot' || p?.kind === 'nodeReboot'
const pending = ref<Pending | null>(null)
const password = ref('')
const code = ref('')
const typed = ref('')
const errs = reactive({ password: '', code: '', form: '' })
const open = computed({ get: () => pending.value !== null, set: (v) => !v && (pending.value = null) })
function ask(p: Pending) {
  password.value = code.value = typed.value = ''
  errs.password = errs.code = errs.form = ''
  pending.value = p
}
const ready = computed(
  () => password.value !== '' && code.value.trim() !== '' && (!needsWord(pending.value) || typed.value.trim().toUpperCase() === WORD),
)

const run = useMutation({
  mutationFn: (p: Pending) => {
    const body = { password: password.value, totp_code: code.value.trim() }
    if (p.kind === 'reboot') return hostApi.reboot(body)
    if (p.kind === 'nodeRestart') return hostApi.nodeRestart(p.id, body)
    if (p.kind === 'nodeReboot') return hostApi.nodeReboot(p.id, body)
    return hostApi.restart(p.name, body)
  },
  meta: { silent: true },
  onSuccess: (_r, p) => {
    pending.value = null
    toast.success(p.kind === 'reboot' || p.kind === 'nodeReboot' ? t('host.rebooting') : t('host.restarted', { name: p.name }))
    setTimeout(() => void qc.invalidateQueries({ queryKey: ['host', 'services'] }), 6000)
  },
  onError: (e) => {
    const c = e instanceof ApiError ? e.code : ''
    if (c === 'invalid_password') errs.password = t('errors.invalid_password')
    else if (c === 'totp_invalid' || c === 'invalid_totp') errs.code = t('errors.totp_invalid')
    else if (c === 'totp_required') errs.form = t('dbsec.need2fa')
    else errs.form = errorMessage(e)
  },
})

const stateCls = (s: string) =>
  s === 'active' ? 'bg-primary/10 text-primary' : s === 'failed' ? 'bg-destructive/10 text-destructive' : 'bg-muted text-muted-foreground'
const title = computed(() => {
  const p = pending.value
  if (!p) return ''
  if (p.kind === 'reboot') return t('host.reboot.confirmTitle')
  if (p.kind === 'nodeReboot') return t('host.nodes.rebootTitle', { name: p.name })
  return t('host.confirmTitle', { name: p.kind === 'nodeRestart' ? `bs-node (${p.name})` : p.name })
})
</script>

<template>
  <PageHeader :title="t('host.title')" :description="t('host.description')" />
  <p v-if="!isOwner" class="rounded-lg border p-4 text-sm">{{ t('dbsec.ownerOnly') }}</p>
  <template v-else>
    <p v-if="!has2fa" class="mb-4 flex gap-2 rounded-lg border border-warning/40 bg-warning/10 p-3 text-sm">
      <TriangleAlert class="mt-0.5 size-4 shrink-0" aria-hidden="true" />
      <span>
        {{ t('host.need2fa') }}
        <RouterLink :to="{ name: 'profile' }" class="font-medium underline">{{ t('dbsec.open2fa') }}</RouterLink>
      </span>
    </p>
    <div class="grid gap-6 xl:grid-cols-2">
      <Card>
        <CardHeader>
          <CardTitle>{{ t('host.services') }}</CardTitle>
          <CardDescription>{{ t('host.servicesHint') }}</CardDescription>
        </CardHeader>
        <CardContent>
          <QueryError v-if="q.isError.value" :error="q.error.value" @retry="q.refetch()" />
          <Skeleton v-else-if="!q.data.value" class="h-40 w-full" />
          <ul v-else class="divide-y text-sm">
            <li v-for="s in q.data.value" :key="s.name" class="flex flex-wrap items-center gap-3 py-2.5">
              <span class="font-mono">{{ s.name }}</span>
              <span :class="['rounded-full px-2 py-0.5 text-xs font-medium', stateCls(s.active)]">{{ te(`host.state.${s.active}`) ? t(`host.state.${s.active}`) : s.active }}</span>
              <span class="min-w-0 flex-1 truncate text-xs text-muted-foreground">{{ since(s.since) }}</span>
              <Button variant="outline" size="sm" :disabled="!has2fa" @click="ask({ kind: 'service', name: s.name })">
                <RotateCcw /> {{ t('host.restart') }}
              </Button>
            </li>
          </ul>
          <p class="mt-3 text-xs text-muted-foreground">{{ t('host.effects') }}</p>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle class="flex items-center gap-2"><Power class="size-4" aria-hidden="true" /> {{ t('host.reboot.title') }}</CardTitle>
          <CardDescription>{{ t('host.reboot.description') }}</CardDescription>
        </CardHeader>
        <CardContent class="flex flex-col gap-3 text-sm">
          <p>{{ t('host.reboot.effects') }}</p>
          <div>
            <Button variant="destructive" :disabled="!has2fa" @click="ask({ kind: 'reboot' })"><Power /> {{ t('host.reboot.button') }}</Button>
          </div>
        </CardContent>
      </Card>

      <Card class="xl:col-span-2">
        <CardHeader>
          <CardTitle>{{ t('host.nodes.title') }}</CardTitle>
          <CardDescription>{{ t('host.nodes.description') }}</CardDescription>
        </CardHeader>
        <CardContent>
          <QueryError v-if="nodes.isError.value" :error="nodes.error.value" @retry="nodes.refetch()" />
          <Skeleton v-else-if="!nodes.data.value" class="h-24 w-full" />
          <p v-else-if="!nodes.data.value.length" class="text-sm text-muted-foreground">{{ t('host.nodes.none') }}</p>
          <ul v-else class="divide-y text-sm">
            <li v-for="n in nodes.data.value" :key="n.id" class="flex flex-wrap items-center gap-3 py-2.5">
              <span class="font-medium">{{ n.name }}</span>
              <span :class="['rounded-full px-2 py-0.5 text-xs font-medium', n.status === 'online' ? stateCls('active') : stateCls('')]">{{ te(`host.state.${n.status}`) ? t(`host.state.${n.status}`) : n.status }}</span>
              <span class="min-w-0 flex-1 truncate font-mono text-xs text-muted-foreground">{{ n.hostname !== n.name ? n.hostname : '' }}</span>
              <Button variant="outline" size="sm" :disabled="!has2fa || n.status !== 'online'" @click="ask({ kind: 'nodeRestart', id: n.id, name: n.name ?? n.hostname })">
                <RotateCcw /> {{ t('host.nodes.restart') }}
              </Button>
              <Button variant="outline" size="sm" :disabled="!has2fa || n.status !== 'online'" @click="ask({ kind: 'nodeReboot', id: n.id, name: n.name ?? n.hostname })">
                <Power /> {{ t('host.nodes.reboot') }}
              </Button>
            </li>
          </ul>
        </CardContent>
      </Card>
    </div>
  </template>

  <ResponsiveDialog v-model:open="open" role="alertdialog" :title="title" :description="t('dbsec.confirm.body')">
    <form id="host-confirm" class="flex flex-col gap-4" @submit.prevent="ready && pending && run.mutate(pending)">
      <div v-if="needsWord(pending)" class="flex flex-col gap-1.5">
        <label for="host-word" class="text-sm font-medium">{{ t('host.reboot.type', { word: WORD }) }}</label>
        <input id="host-word" v-model="typed" autocomplete="off" spellcheck="false" :placeholder="WORD" :class="[inputCls, 'font-mono']" />
      </div>
      <ReauthFields v-model:password="password" v-model:code="code" id-prefix="host" :password-error="errs.password" :code-error="errs.code" />
      <p v-if="errs.form" class="text-sm font-medium text-destructive" aria-live="assertive">{{ errs.form }}</p>
    </form>
    <template #footer>
      <Button variant="outline" size="lg" @click="pending = null">{{ t('common.cancel') }}</Button>
      <Button type="submit" form="host-confirm" size="lg" :variant="needsWord(pending) ? 'destructive' : 'default'" :disabled="!ready || run.isPending.value">{{
        t('dbsec.confirm.go')
      }}</Button>
    </template>
  </ResponsiveDialog>
</template>
