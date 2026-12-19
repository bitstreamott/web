<script setup lang="ts">
import { Copy, Database, KeyRound, ShieldAlert, Trash2, TriangleAlert } from '@lucide/vue'
import { useMutation, useQuery, useQueryClient } from '@tanstack/vue-query'
import { computed, reactive, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { toast } from 'vue-sonner'
import { ApiError } from '@/api/client'
import { errorMessage } from '@/api/errors'
import { databaseApi } from '@/api/ops'
import type { DatabaseAccess, DatabaseAccessCreated } from '@/api/types'
import PageHeader from '@/components/common/PageHeader.vue'
import QueryError from '@/components/common/QueryError.vue'
import ResponsiveDialog from '@/components/common/ResponsiveDialog.vue'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import SkeletonForm from '@/components/common/skeletons/SkeletonForm.vue'
import { useFormat } from '@/composables/useFormat'
import ReauthFields from '@/pages/modules/ReauthFields.vue'
import { inputCls } from '@/pages/modules/words'
import { useAuthStore } from '@/stores/auth'

/**
 * Owner only: external database logins by single IP, how the panel logs in to its own
 * database, and a new Redis password. Every change asks for the password and a 2FA code.
 */
const { t } = useI18n()
const fmt = useFormat()
const auth = useAuthStore()
const qc = useQueryClient()
const isOwner = computed(() => auth.user?.group.builtin === 'owner')
const has2fa = computed(() => auth.user?.totp_enabled ?? false)

const q = useQuery({ queryKey: ['security', 'database'], queryFn: databaseApi.status, enabled: isOwner })
const st = computed(() => q.data.value)

// New access form.
const form = reactive<{ name: string; ip: string; mode: 'read' | 'write'; days: number; accept: boolean }>({ name: '', ip: '', mode: 'read', days: 30, accept: false })
const DAYS = [1, 7, 30, 90, 365, 0]
const IP_RE = /^([0-9]{1,3}(\.[0-9]{1,3}){3}|[0-9a-fA-F:]*:[0-9a-fA-F:.]*)$/
const ipError = computed(() => (form.ip && !IP_RE.test(form.ip.trim()) ? t('dbsec.access.ipError') : ''))
const formReady = computed(() => form.name.trim() !== '' && form.ip.trim() !== '' && !ipError.value && form.accept)

// One confirm dialog for every change.
type Pending =
  | { kind: 'grant' }
  | { kind: 'revoke'; access: DatabaseAccess }
  | { kind: 'local'; mode: 'peer' | 'password' }
  | { kind: 'redis' }
const pending = ref<Pending | null>(null)
const password = ref('')
const code = ref('')
const errs = reactive({ password: '', code: '', form: '' })
const confirmOpen = computed({ get: () => pending.value !== null, set: (v) => !v && (pending.value = null) })
function ask(p: Pending) {
  password.value = code.value = ''
  errs.password = errs.code = errs.form = ''
  pending.value = p
}

const created = ref<DatabaseAccessCreated | null>(null)
const createdOpen = computed({ get: () => created.value !== null, set: (v) => !v && (created.value = null) })
const host = window.location.hostname

const run = useMutation({
  mutationFn: async (p: Pending) => {
    const body = { password: password.value, totp_code: code.value.trim() }
    switch (p.kind) {
      case 'grant':
        return databaseApi.grant({ ...body, name: form.name.trim(), ip: form.ip.trim(), mode: form.mode, days: form.days as 0, accept_risks: form.accept })
      case 'revoke':
        return databaseApi.revoke(p.access.id, body)
      case 'local':
        return databaseApi.localAuth(p.mode, body)
      case 'redis':
        return databaseApi.redisPassword(body)
    }
  },
  meta: { silent: true },
  onSuccess: (res, p) => {
    pending.value = null
    if (p.kind === 'grant') {
      created.value = res as DatabaseAccessCreated
      Object.assign(form, { name: '', ip: '', accept: false })
    } else if (p.kind === 'revoke') toast.success(t('dbsec.access.revoked'))
    else toast.success(t('dbsec.restarting'))
    // The panel restarts after a local login or Redis change: read again once it is back.
    setTimeout(() => void qc.invalidateQueries({ queryKey: ['security', 'database'] }), p.kind === 'local' || p.kind === 'redis' ? 6000 : 0)
  },
  onError: (e) => {
    const c = e instanceof ApiError ? e.code : ''
    if (c === 'invalid_password') errs.password = t('errors.invalid_password')
    else if (c === 'totp_invalid' || c === 'invalid_totp') errs.code = t('errors.totp_invalid')
    else if (c === 'totp_required') errs.form = t('dbsec.need2fa')
    else errs.form = errorMessage(e)
  },
})

const confirmTitle = computed(() => (pending.value ? t(`dbsec.confirm.${pending.value.kind}`) : ''))
function copy(s: string) {
  void navigator.clipboard.writeText(s).then(() => toast.success(t('dbsec.copied')))
}
const connString = computed(() =>
  created.value ? `postgresql://${created.value.user}:${created.value.password}@${host}:${created.value.port}/bitstream?sslmode=require` : '',
)
</script>

<template>
  <PageHeader :title="t('dbsec.title')" :description="t('dbsec.description')" />

  <p v-if="!isOwner" class="rounded-lg border p-4 text-sm">{{ t('dbsec.ownerOnly') }}</p>
  <template v-else>
    <p v-if="!has2fa" class="mb-4 flex gap-2 rounded-lg border border-warning/40 bg-warning/10 p-3 text-sm">
      <TriangleAlert class="mt-0.5 size-4 shrink-0" aria-hidden="true" />
      <span>
        {{ t('dbsec.need2fa') }}
        <RouterLink :to="{ name: 'profile' }" class="font-medium underline">{{ t('dbsec.open2fa') }}</RouterLink>
      </span>
    </p>
    <QueryError v-if="q.isError.value" :error="q.error.value" @retry="q.refetch()" />
    <SkeletonForm v-else-if="!st" />
    <p v-else-if="!st.available" class="rounded-lg border p-4 text-sm">{{ st.reason || t('dbsec.notHere') }}</p>
    <div v-else class="grid gap-6 xl:grid-cols-2">
      <!-- How the panel logs in to its own database -->
      <Card>
        <CardHeader>
          <CardTitle class="flex items-center gap-2"><Database class="size-4" aria-hidden="true" /> {{ t('dbsec.local.title') }}</CardTitle>
          <CardDescription>{{ t(`dbsec.local.now.${st.local_auth === 'peer' ? 'peer' : 'password'}`) }}</CardDescription>
        </CardHeader>
        <CardContent class="flex flex-col gap-3 text-sm">
          <p>{{ t('dbsec.local.peer') }}</p>
          <p>{{ t('dbsec.local.password') }}</p>
          <p class="text-muted-foreground">{{ t('dbsec.local.restart') }}</p>
          <div>
            <Button v-if="st.local_auth === 'peer'" variant="outline" :disabled="!has2fa" @click="ask({ kind: 'local', mode: 'password' })">{{ t('dbsec.local.toPassword') }}</Button>
            <Button v-else :disabled="!has2fa" @click="ask({ kind: 'local', mode: 'peer' })">{{ t('dbsec.local.toPeer') }}</Button>
          </div>
        </CardContent>
      </Card>

      <!-- Redis -->
      <Card>
        <CardHeader>
          <CardTitle class="flex items-center gap-2"><KeyRound class="size-4" aria-hidden="true" /> {{ t('dbsec.redis.title') }}</CardTitle>
          <CardDescription>{{ t('dbsec.redis.description') }}</CardDescription>
        </CardHeader>
        <CardContent class="flex flex-col gap-3 text-sm">
          <p v-if="!st.redis_local" class="text-muted-foreground">{{ t('dbsec.redis.notLocal') }}</p>
          <template v-else>
            <p>{{ t('dbsec.redis.how') }}</p>
            <div><Button variant="outline" :disabled="!has2fa" @click="ask({ kind: 'redis' })">{{ t('dbsec.redis.rotate') }}</Button></div>
          </template>
        </CardContent>
      </Card>

      <!-- External access -->
      <Card class="xl:col-span-2">
        <CardHeader>
          <CardTitle class="flex items-center gap-2"><ShieldAlert class="size-4" aria-hidden="true" /> {{ t('dbsec.access.title') }}</CardTitle>
          <CardDescription>{{ t('dbsec.access.description') }}</CardDescription>
        </CardHeader>
        <CardContent class="flex flex-col gap-5 text-sm">
          <div class="rounded-lg border border-warning/40 bg-warning/10 p-3">
            <p class="mb-2 flex items-center gap-2 font-medium"><TriangleAlert class="size-4" aria-hidden="true" /> {{ t('dbsec.risks.title') }}</p>
            <ul class="list-disc space-y-1 pl-5">
              <li v-for="k in ['data', 'write', 'ip', 'password', 'firewall']" :key="k">{{ t(`dbsec.risks.${k}`) }}</li>
            </ul>
          </div>
          <p v-if="!st.firewall" class="flex gap-2 text-destructive"><TriangleAlert class="mt-0.5 size-4 shrink-0" aria-hidden="true" /> {{ t('dbsec.access.noFirewall') }}</p>

          <table v-if="st.accesses.length" class="w-full text-left">
            <thead class="text-xs text-muted-foreground">
              <tr>
                <th class="py-1 font-medium">{{ t('dbsec.access.name') }}</th>
                <th class="py-1 font-medium">{{ t('dbsec.access.ip') }}</th>
                <th class="py-1 font-medium">{{ t('dbsec.access.mode') }}</th>
                <th class="py-1 font-medium">{{ t('dbsec.access.until') }}</th>
                <th class="py-1"><span class="sr-only">{{ t('dbsec.access.revoke') }}</span></th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="a in st.accesses" :key="a.id" class="border-t">
                <td class="py-2">
                  {{ a.name }}<br /><span class="font-mono text-xs text-muted-foreground">{{ a.role }}</span>
                </td>
                <td class="py-2 font-mono">{{ a.ip }}</td>
                <td class="py-2">{{ t(`dbsec.mode.${a.mode}`) }}</td>
                <td class="py-2">{{ a.expires_at ? fmt.dateTime(a.expires_at) : t('dbsec.days.0') }}</td>
                <td class="py-2 text-right">
                  <Button variant="ghost" size="sm" class="text-destructive hover:text-destructive" :disabled="!has2fa" @click="ask({ kind: 'revoke', access: a })">
                    <Trash2 /> {{ t('dbsec.access.revoke') }}
                  </Button>
                </td>
              </tr>
            </tbody>
          </table>
          <p v-else class="text-muted-foreground">{{ t('dbsec.access.none') }}</p>

          <form class="grid gap-4 border-t pt-4 md:grid-cols-2" @submit.prevent="formReady && ask({ kind: 'grant' })">
            <p class="font-medium md:col-span-2">{{ t('dbsec.access.new') }}</p>
            <div class="flex flex-col gap-1.5">
              <label for="dba-name" class="font-medium">{{ t('dbsec.access.name') }}</label>
              <input id="dba-name" v-model="form.name" maxlength="64" :placeholder="t('dbsec.access.namePlaceholder')" :class="inputCls" />
            </div>
            <div class="flex flex-col gap-1.5">
              <label for="dba-ip" class="font-medium">{{ t('dbsec.access.ip') }}</label>
              <input id="dba-ip" v-model="form.ip" placeholder="203.0.113.10" spellcheck="false" :aria-invalid="Boolean(ipError) || undefined" :class="[inputCls, 'font-mono']" />
              <p class="text-xs" :class="ipError ? 'font-medium text-destructive' : 'text-muted-foreground'">{{ ipError || t('dbsec.access.ipHint') }}</p>
            </div>
            <div class="flex flex-col gap-1.5">
              <label for="dba-mode" class="font-medium">{{ t('dbsec.access.mode') }}</label>
              <select id="dba-mode" v-model="form.mode" :class="inputCls">
                <option value="read">{{ t('dbsec.mode.read') }}</option>
                <option value="write">{{ t('dbsec.mode.write') }}</option>
              </select>
              <p class="text-xs text-muted-foreground">{{ t(`dbsec.modeHint.${form.mode}`) }}</p>
            </div>
            <div class="flex flex-col gap-1.5">
              <label for="dba-days" class="font-medium">{{ t('dbsec.access.until') }}</label>
              <select id="dba-days" v-model.number="form.days" :class="inputCls">
                <option v-for="d in DAYS" :key="d" :value="d">{{ t(`dbsec.days.${d}`) }}</option>
              </select>
            </div>
            <label class="flex items-start gap-2 md:col-span-2">
              <input v-model="form.accept" type="checkbox" class="mt-1" />
              <span>{{ t('dbsec.access.accept') }}</span>
            </label>
            <div class="md:col-span-2">
              <Button type="submit" :disabled="!formReady || !has2fa">{{ t('dbsec.access.create') }}</Button>
            </div>
          </form>
        </CardContent>
      </Card>
    </div>
  </template>

  <ResponsiveDialog v-model:open="confirmOpen" role="alertdialog" :title="confirmTitle" :description="t('dbsec.confirm.body')">
    <form id="dbsec-confirm" class="flex flex-col gap-4" @submit.prevent="pending && run.mutate(pending)">
      <ReauthFields v-model:password="password" v-model:code="code" id-prefix="dbsec" :password-error="errs.password" :code-error="errs.code" />
      <p v-if="errs.form" class="text-sm font-medium text-destructive" aria-live="assertive">{{ errs.form }}</p>
    </form>
    <template #footer>
      <Button variant="outline" size="lg" @click="pending = null">{{ t('common.cancel') }}</Button>
      <Button type="submit" form="dbsec-confirm" size="lg" :disabled="!password || !code.trim() || run.isPending.value">{{ t('dbsec.confirm.go') }}</Button>
    </template>
  </ResponsiveDialog>

  <ResponsiveDialog v-model:open="createdOpen" :title="t('dbsec.created.title')" :description="t('dbsec.created.once')">
    <dl v-if="created" class="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-2 text-sm">
      <dt class="text-muted-foreground">{{ t('dbsec.created.host') }}</dt>
      <dd class="font-mono">{{ host }}</dd>
      <dt class="text-muted-foreground">{{ t('dbsec.created.port') }}</dt>
      <dd class="font-mono">{{ created.port }}</dd>
      <dt class="text-muted-foreground">{{ t('dbsec.created.database') }}</dt>
      <dd class="font-mono">bitstream</dd>
      <dt class="text-muted-foreground">{{ t('dbsec.created.user') }}</dt>
      <dd class="font-mono">{{ created.user }}</dd>
      <dt class="text-muted-foreground">{{ t('dbsec.created.password') }}</dt>
      <dd class="flex items-center gap-2 font-mono break-all">
        {{ created.password }}
        <Button variant="ghost" size="icon" :aria-label="t('dbsec.copy')" @click="copy(created.password ?? '')"><Copy /></Button>
      </dd>
      <dt class="text-muted-foreground">SSL</dt>
      <dd class="font-mono">sslmode={{ created.sslmode }}</dd>
      <dt class="text-muted-foreground">{{ t('dbsec.created.cert') }}</dt>
      <dd class="font-mono text-xs break-all">{{ created.cert_sha256 }}</dd>
    </dl>
    <div v-if="created" class="mt-4 flex flex-col gap-1.5 text-sm">
      <p class="text-muted-foreground">{{ t('dbsec.created.hostHint') }}</p>
      <div class="flex items-center gap-2">
        <code class="min-w-0 flex-1 rounded bg-muted p-2 text-xs break-all">{{ connString }}</code>
        <Button variant="ghost" size="icon" :aria-label="t('dbsec.copy')" @click="copy(connString)"><Copy /></Button>
      </div>
      <p v-if="!created.firewall" class="text-destructive">{{ t('dbsec.access.noFirewall') }}</p>
    </div>
    <template #footer>
      <Button size="lg" @click="created = null">{{ t('dbsec.created.done') }}</Button>
    </template>
  </ResponsiveDialog>
</template>
