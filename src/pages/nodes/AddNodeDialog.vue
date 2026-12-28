<script setup lang="ts">
import { CircleCheck, CircleX, LoaderCircle, TriangleAlert } from '@lucide/vue'
import { useMutation, useQuery, useQueryClient } from '@tanstack/vue-query'
import { computed, reactive, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { ApiError } from '@/api/client'
import { errorMessage } from '@/api/errors'
import { opsNodesApi, settingsApi } from '@/api/ops'
import type { JoinToken, NodeSetup, SSHCheckResult, SSHHostKey } from '@/api/types'
import CopyField from '@/components/common/CopyField.vue'
import ResponsiveDialog from '@/components/common/ResponsiveDialog.vue'
import { Button } from '@/components/ui/button'
import { useFormat } from '@/composables/useFormat'
import { useAuthStore } from '@/stores/auth'
import NodeSetupProgress from './NodeSetupProgress.vue'
import ProxyBackendsPicker from './ProxyBackendsPicker.vue'

/**
 * Adds a server (a node, or a proxy in front of chosen nodes) with its address and login.
 * form: data. review: the host key is confirmed before the login is sent, then the panel looks at
 * the machine and at DNS without changing them. progress: install to the first viewer
 * (NodeSetupProgress), also opened later through `setup`. manual: the command for a server without SSH.
 */
const open = defineModel<boolean>('open', { default: false })
const props = withDefaults(defineProps<{ role?: 'node' | 'proxy'; setup?: number | null }>(), { role: 'node', setup: null })
const { t, te } = useI18n()
const fmt = useFormat()
const auth = useAuthStore()
const qc = useQueryClient()
const isProxy = computed(() => props.role === 'proxy')
const needsCode = computed(() => auth.user?.totp_enabled ?? false)

const view = ref<'form' | 'review' | 'progress' | 'manual'>('form')
const blank = { name: '', host: '', port: 22, user: 'root', method: 'password' as 'password' | 'key', password: '', key: '', passphrase: '', sudo: '', prefix: '', typed: '', hideIp: true }
const f = reactive({ ...blank })
const picked = ref<string[]>([])
const backends = ref<number[]>([])
const hostKey = ref<SSHHostKey | null>(null)
const result = ref<SSHCheckResult | null>(null)
const panelPassword = ref('')
const code = ref('')
const formError = ref('')
const setupId = ref<number | null>(null)
const command = ref<JoinToken | null>(null)

function clearSecrets() {
  f.password = f.key = f.passphrase = f.sudo = panelPassword.value = code.value = ''
}

// The domains of the panel in Cloudflare, and the first free s1, s2...
const cf = useQuery({ queryKey: ['cloudflare'], queryFn: settingsApi.cloudflare, enabled: open, retry: false, meta: { silent: true } })
const nodes = useQuery({ queryKey: ['nodes', 'names'], queryFn: () => opsNodesApi.list({ per_page: 200 }), enabled: open, meta: { silent: true } })
const zones = computed(() => (cf.data.value?.token_set ? (cf.data.value.domains ?? []) : []).map((z) => ({ id: z.zone_id, name: z.name ?? '', all: z.servers === 'all' })))
const usual = () => zones.value.filter((z) => z.all).map((z) => z.name)
const taken = computed(() => new Set((nodes.data.value?.data ?? []).flatMap((n) => [n.public_host, ...(n.domains ?? [])]).map((d) => d?.split('.')[0])))
const nextPrefix = computed(() => {
  let i = 1
  while (taken.value.has(`s${i}`)) i++
  return `s${i}`
})
let suggested = ''
function suggest() {
  if (f.prefix === suggested && nodes.data.value) f.prefix = suggested = nextPrefix.value
}
watch([nextPrefix, () => nodes.data.value], suggest)
watch(
  zones,
  () => {
    if (!picked.value.length && view.value === 'form') picked.value = usual()
  },
  { immediate: true },
)

watch(
  open,
  (v) => {
    if (!v) return clearSecrets()
    Object.assign(f, blank)
    suggested = ''
    suggest()
    picked.value = usual()
    backends.value = []
    hostKey.value = result.value = command.value = null
    formError.value = ''
    setupId.value = props.setup
    view.value = props.setup ? 'progress' : 'form'
  },
  { immediate: true },
)

const names = computed(() => {
  const p = f.prefix.trim().toLowerCase()
  if (zones.value.length) return p ? zones.value.filter((z) => picked.value.includes(z.name)).map((z) => `${p}.${z.name}`) : []
  return [...new Set(f.typed.toLowerCase().split(/[\s,]+/).filter(Boolean))] // no Cloudflare: typed by hand
})
const login = computed(() => ({
  host: f.host.trim(),
  port: f.port,
  user: f.user.trim(),
  ...(f.method === 'password' ? { ssh_password: f.password } : { private_key: f.key, passphrase: f.passphrase || undefined, sudo_password: f.sudo || undefined }),
  host_key: hostKey.value?.fingerprint ?? '',
}))

// SSH codes have their own texts; everything else goes through the common errors.
function explain(e: unknown) {
  const key = e instanceof ApiError ? `ops.nodes.ssh.err.${e.code}` : ''
  formError.value = key && te(key) ? t(key) : errorMessage(e)
}

// The key of the server is taken as is on the first contact (the owner's choice: nobody compares it)
// and then pinned: the check and the install refuse a server that shows another one.
const check = useMutation({
  mutationFn: async () => {
    hostKey.value ??= await opsNodesApi.sshHostKey({ host: f.host.trim(), port: f.port })
    return opsNodesApi.sshCheck({ ...login.value, domains: names.value, role: props.role })
  },
  onMutate: () => (formError.value = ''),
  onSuccess: (r) => {
    result.value = r
    view.value = 'review'
  },
  onError: explain,
  meta: { silent: true },
})
function start() {
  hostKey.value = null // maybe another address
  check.mutate()
}
const install = useMutation({
  mutationFn: () =>
    opsNodesApi.sshInstall({
      ...login.value,
      server: { name: f.name.trim(), domains: names.value, role: props.role, proxy_backends: isProxy.value ? backends.value : undefined, proxied: f.hideIp },
      password: panelPassword.value,
      totp_code: needsCode.value ? code.value.trim() : undefined,
    }),
  onMutate: () => (formError.value = ''),
  onSuccess: (r) => {
    clearSecrets()
    setupId.value = r.join_token_id
    view.value = 'progress'
    void qc.invalidateQueries({ queryKey: ['node-setups'] })
  },
  onError: explain,
  meta: { silent: true },
})

// A failed install starts over with the same data; only the login is typed again.
function again(s: NodeSetup) {
  const ds = s.domains.map((d) => d.domain)
  const p = ds[0]?.split('.')[0] ?? ''
  Object.assign(f, { ...blank, name: s.name, host: s.host, prefix: p || nextPrefix.value, typed: ds.join(' ') })
  picked.value = zones.value.filter((z) => ds.includes(`${p}.${z.name}`)).map((z) => z.name)
  view.value = 'form'
}

// ---- the command, for a server without SSH ----
const manual = useMutation({
  mutationFn: () =>
    opsNodesApi.createJoinToken({ note: f.name.trim() || undefined, ttl_minutes: 60, domain: names.value[0], role: props.role, proxy_backends: isProxy.value ? backends.value : undefined }),
  onMutate: () => (formError.value = ''),
  onSuccess: (j) => {
    command.value = j
    view.value = 'manual'
  },
  onError: explain,
  meta: { silent: true },
})
const tokens = useQuery({
  queryKey: ['node-join-tokens'],
  queryFn: opsNodesApi.joinTokens,
  enabled: computed(() => open.value && view.value === 'manual' && !joined.value),
  refetchInterval: 3000,
  meta: { silent: true },
})
const joined = computed((): number | null => (tokens.data.value ?? []).find((j) => j.id === command.value?.id)?.used_by_node_id ?? null)

const title = computed(() => t(isProxy.value ? 'ops.nodes.proxy.join.title' : 'ops.nodes.join.title'))
const description = computed(() => {
  if (view.value === 'form') return t(isProxy.value ? 'ops.nodes.proxy.join.description' : 'ops.nodes.join.description')
  return t(view.value === 'review' ? 'ops.nodes.setup.checkIntro' : view.value === 'progress' ? 'ops.nodes.setup.canClose' : 'ops.nodes.setup.manualBody')
})
const needsBackends = computed(() => isProxy.value && !backends.value.length)
const canReview = computed(() => f.name.trim() && f.host.trim() && f.user.trim() && (f.method === 'password' ? f.password : f.key.trim()) && (!picked.value.length || f.prefix.trim()) && !needsBackends.value)
const canInstall = computed(() => result.value?.ready && panelPassword.value && (!needsCode.value || code.value.trim()))
const checkText = (c: SSHCheckResult['checks'][number]) => t(`ops.nodes.setup.checks.${c.id}.${c.status === 'ok' ? 'ok' : 'bad'}`, { detail: c.detail })
const conflicts = computed(() => (result.value?.domains ?? []).filter((d) => d.state !== 'free' && d.state !== 'ok'))

const inputCls =
  'h-11 w-full rounded-lg border border-input bg-card px-3 text-base outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 md:h-9 md:text-sm dark:bg-input/30'
</script>

<template>
  <ResponsiveDialog v-model:open="open" :title="title" :description="description" class="sm:max-w-2xl">
    <form v-if="view === 'form'" id="add-node-form" class="grid gap-4" autocomplete="off" @submit.prevent="start">
      <div class="flex flex-col gap-1.5">
        <label for="add-name" class="text-sm font-medium">{{ t('ops.nodes.setup.name') }}</label>
        <input id="add-name" v-model="f.name" required maxlength="50" :placeholder="t('ops.nodes.setup.namePlaceholder')" :class="inputCls" />
      </div>
      <div class="grid gap-3 sm:grid-cols-[1fr_6rem]">
        <div class="flex flex-col gap-1.5">
          <label for="add-host" class="text-sm font-medium">{{ t('ops.nodes.ssh.host') }}</label>
          <input id="add-host" v-model="f.host" required autocapitalize="off" spellcheck="false" placeholder="203.0.113.20" :class="inputCls" />
        </div>
        <div class="flex flex-col gap-1.5">
          <label for="add-port" class="text-sm font-medium">{{ t('ops.nodes.ssh.port') }}</label>
          <input id="add-port" v-model.number="f.port" type="number" min="1" max="65535" inputmode="numeric" :class="inputCls" />
        </div>
      </div>
      <div class="grid gap-3 sm:grid-cols-2">
        <div class="flex flex-col gap-1.5">
          <label for="add-user" class="text-sm font-medium">{{ t('ops.nodes.ssh.user') }}</label>
          <input id="add-user" v-model="f.user" required autocapitalize="off" spellcheck="false" aria-describedby="add-root-hint" :class="inputCls" />
        </div>
        <fieldset class="flex flex-col gap-1.5">
          <legend class="mb-1.5 text-sm font-medium">{{ t('ops.nodes.setup.method') }}</legend>
          <div class="flex h-11 items-center gap-5 text-sm md:h-9">
            <label class="flex items-center gap-2"><input v-model="f.method" type="radio" value="password" /> {{ t('ops.nodes.ssh.password') }}</label>
            <label class="flex items-center gap-2"><input v-model="f.method" type="radio" value="key" /> {{ t('ops.nodes.setup.key') }}</label>
          </div>
        </fieldset>
        <div v-if="f.method === 'password'" class="flex flex-col gap-1.5 sm:col-span-2">
          <label for="add-password" class="text-sm font-medium">{{ t('ops.nodes.setup.serverPassword') }}</label>
          <input id="add-password" v-model="f.password" type="password" autocomplete="off" :class="inputCls" />
        </div>
        <template v-else>
          <div class="flex flex-col gap-1.5 sm:col-span-2">
            <label for="add-key" class="text-sm font-medium">{{ t('ops.nodes.setup.privateKey') }}</label>
            <textarea id="add-key" v-model="f.key" rows="4" spellcheck="false" autocomplete="off" placeholder="-----BEGIN OPENSSH PRIVATE KEY-----" :class="[inputCls, 'h-auto py-2 font-mono text-xs md:h-auto md:text-xs']" />
          </div>
          <div class="flex flex-col gap-1.5">
            <label for="add-passphrase" class="text-sm font-medium">{{ t('ops.nodes.setup.passphrase') }}</label>
            <input id="add-passphrase" v-model="f.passphrase" type="password" autocomplete="off" :class="inputCls" />
          </div>
          <div v-if="f.user.trim() !== 'root'" class="flex flex-col gap-1.5">
            <label for="add-sudo" class="text-sm font-medium">{{ t('ops.nodes.setup.sudo') }}</label>
            <input id="add-sudo" v-model="f.sudo" type="password" autocomplete="off" :class="inputCls" />
          </div>
        </template>
        <p id="add-root-hint" class="text-[13px] text-muted-foreground sm:col-span-2">{{ t('ops.nodes.ssh.rootHint') }} {{ t('ops.nodes.ssh.never') }}</p>
      </div>

      <div class="space-y-3 border-t pt-4">
        <template v-if="zones.length">
          <div class="flex flex-col gap-1.5">
            <label for="add-prefix" class="text-sm font-medium">{{ t('ops.nodes.setup.prefix') }}</label>
            <input id="add-prefix" v-model="f.prefix" maxlength="63" autocapitalize="off" spellcheck="false" :class="[inputCls, 'sm:w-40']" />
          </div>
          <ul class="space-y-1" :aria-label="t('ops.nodes.setup.domains')">
            <li v-for="z in zones" :key="z.id">
              <label class="flex min-h-9 items-center gap-2 text-sm break-all">
                <input v-model="picked" type="checkbox" :value="z.name" /> <span><span class="font-medium">{{ f.prefix.trim().toLowerCase() || '?' }}</span>.{{ z.name }}</span>
              </label>
            </li>
          </ul>
          <label class="flex items-start gap-2 text-sm">
            <input v-model="f.hideIp" type="checkbox" class="mt-1" aria-describedby="add-hide-hint" />
            <span><span class="font-medium">{{ t('ops.nodes.setup.hideIp') }}</span><span id="add-hide-hint" class="block text-[13px] text-muted-foreground">{{ t('ops.nodes.setup.hideIpHint') }}</span></span>
          </label>
        </template>
        <div v-else-if="!cf.isPending.value" class="flex flex-col gap-1.5">
          <label for="add-domains" class="text-sm font-medium">{{ t('ops.nodes.setup.domains') }}</label>
          <input id="add-domains" v-model="f.typed" inputmode="url" autocapitalize="off" spellcheck="false" placeholder="edge1.example.com" aria-describedby="add-domains-hint" :class="inputCls" />
          <p id="add-domains-hint" class="text-[13px] text-muted-foreground">{{ t('ops.nodes.setup.noCloudflare') }}</p>
        </div>
      </div>
      <div v-if="isProxy" class="space-y-3 border-t pt-4"><ProxyBackendsPicker v-model="backends" /></div>
      <p v-if="formError" role="alert" class="rounded-lg bg-destructive/10 px-3 py-2.5 text-sm text-destructive">{{ formError }}</p>
      <button type="button" class="justify-self-start py-1 text-left text-[13px] text-muted-foreground underline underline-offset-4 disabled:opacity-50" :disabled="manual.isPending.value || needsBackends" @click="manual.mutate()">
        {{ t('ops.nodes.setup.manual') }}
      </button>
    </form>

    <div v-else-if="view === 'review'" class="space-y-4">
      <p v-if="check.isPending.value" class="flex items-center gap-2 text-sm" role="status"><LoaderCircle class="size-4 animate-spin" /> {{ t('ops.nodes.setup.checking') }}</p>
      <template v-if="result">
        <p class="text-sm text-muted-foreground">
          {{ t('ops.nodes.setup.machine', { os: result.os, cores: result.cores, mem: fmt.bytes(result.mem_bytes), disk: fmt.bytes(result.disk_free_bytes) }) }}
        </p>
        <ul class="divide-y rounded-lg border">
          <li v-for="c in result.checks" :key="c.id" class="flex gap-3 px-3 py-2.5 text-sm">
            <CircleCheck v-if="c.status === 'ok'" class="mt-0.5 size-4 shrink-0 text-success" :aria-label="t('ops.nodes.setup.ok')" />
            <TriangleAlert v-else-if="c.status === 'warn'" class="mt-0.5 size-4 shrink-0 text-warning" :aria-label="t('ops.nodes.setup.warn')" />
            <CircleX v-else class="mt-0.5 size-4 shrink-0 text-destructive" :aria-label="t('ops.nodes.setup.fail')" />
            <div class="min-w-0">
              <p>{{ checkText(c) }}</p>
              <template v-if="c.id === 'dns'">
                <p v-for="d in conflicts" :key="d.domain" class="text-[13px] break-all text-muted-foreground">{{ t(`ops.nodes.setup.dns.${d.state}`, { domain: d.domain, detail: d.detail }) }}</p>
              </template>
            </div>
          </li>
        </ul>
        <div v-if="result.ready" class="grid gap-3 sm:grid-cols-2">
          <div class="flex flex-col gap-1.5">
            <label for="add-reauth" class="text-sm font-medium">{{ t('ops.nodes.ssh.reauth') }}</label>
            <input id="add-reauth" v-model="panelPassword" type="password" autocomplete="current-password" :class="inputCls" />
          </div>
          <div v-if="needsCode" class="flex flex-col gap-1.5">
            <label for="add-code" class="text-sm font-medium">{{ t('ops.profile.twofa.codeOrRecovery') }}</label>
            <input id="add-code" v-model="code" autocomplete="one-time-code" autocapitalize="off" spellcheck="false" :class="[inputCls, 'font-mono']" />
          </div>
        </div>
        <p v-else class="text-sm text-muted-foreground">{{ t('ops.nodes.setup.fixFirst') }}</p>
      </template>
      <p v-if="formError" role="alert" class="rounded-lg bg-destructive/10 px-3 py-2.5 text-sm text-destructive">{{ formError }}</p>
    </div>

    <NodeSetupProgress v-else-if="view === 'progress' && setupId" :id="setupId" @close="open = false" @again="again" />

    <div v-else-if="command" class="space-y-4">
      <CopyField :label="t('ops.nodes.setup.command')" :value="command.install_command ?? ''" mono wrap />
      <p v-if="joined" class="flex items-center gap-2 text-sm" role="status"><CircleCheck class="size-4 text-success" /> {{ t('ops.nodes.join.connected') }}</p>
      <p v-else class="flex items-center gap-2 text-sm text-muted-foreground" role="status"><LoaderCircle class="size-4 animate-spin" /> {{ t('ops.nodes.join.waiting') }}</p>
    </div>

    <template #footer>
      <template v-if="view === 'form'">
        <Button variant="outline" size="lg" @click="open = false">{{ t('common.cancel') }}</Button>
        <Button size="lg" type="submit" form="add-node-form" :disabled="!canReview || check.isPending.value">
          <LoaderCircle v-if="check.isPending.value" class="animate-spin" /> {{ t(check.isPending.value ? 'ops.nodes.setup.checking' : 'ops.nodes.setup.next') }}
        </Button>
      </template>
      <template v-else-if="view === 'review'">
        <Button variant="outline" size="lg" :disabled="install.isPending.value" @click="view = 'form'">{{ t('common.back') }}</Button>
        <Button v-if="result?.ready" size="lg" :disabled="!canInstall || install.isPending.value" @click="install.mutate()">
          <LoaderCircle v-if="install.isPending.value" class="animate-spin" /> {{ t('ops.nodes.setup.install') }}
        </Button>
        <Button v-else size="lg" :disabled="check.isPending.value" @click="check.mutate()">{{ t('ops.nodes.setup.checkAgain') }}</Button>
      </template>
      <Button v-else size="lg" @click="open = false">{{ t('common.close') }}</Button>
    </template>
  </ResponsiveDialog>
</template>
