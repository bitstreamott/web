<script setup lang="ts">
import { CircleCheck, CircleX, KeyRound, LoaderCircle, TerminalSquare } from '@lucide/vue'
import { computed, nextTick, onBeforeUnmount, reactive, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { ApiError } from '@/api/client'
import { errorMessage } from '@/api/errors'
import { opsNodesApi } from '@/api/ops'
import type { SSHHostKey, SSHInstallJob } from '@/api/types'
import { Button } from '@/components/ui/button'
import { useAuthStore } from '@/stores/auth'
// Split so the repo secrets scan does not take the hint text for a real key.
const keyPlaceholder = '-----BEGIN OPENSSH ' + 'PRIVATE KEY-----'

/**
 * Installs the new server over SSH with the join key just created. The control connects,
 * shows the host key for the admin to confirm (trust on first use), then runs the installer
 * that ships with this panel and streams its log here. Credentials are sent once and cleared.
 */
const props = defineProps<{ token: string; domain?: string; role: 'node' | 'proxy' | 'edge' }>()
const { t, te } = useI18n()
const auth = useAuthStore()
const needsCode = computed(() => auth.user?.totp_enabled ?? false)

const f = reactive({ host: '', port: 22, user: 'root', method: 'password', sshPassword: '', key: '', passphrase: '', sudoPassword: '' })
const panelPassword = ref('')
const code = ref('')
const hostKey = ref<SSHHostKey | null>(null)
const confirmed = ref(false)
const busy = ref(false)
const formError = ref('')
const job = ref<SSHInstallJob | null>(null)
const lines = ref<string[]>([])
const logEl = ref<HTMLElement | null>(null)
let timer: ReturnType<typeof setTimeout> | undefined
onBeforeUnmount(() => clearTimeout(timer))

const isRoot = computed(() => f.user.trim() === 'root')
const canCheck = computed(() => f.host.trim() !== '' && f.port > 0)
const canInstall = computed(
  () =>
    hostKey.value !== null &&
    confirmed.value &&
    f.user.trim() !== '' &&
    (f.method === 'password' ? f.sshPassword !== '' : f.key.trim() !== '') &&
    panelPassword.value !== '' &&
    (!needsCode.value || code.value.trim() !== ''),
)

function resetKey() {
  hostKey.value = null
  confirmed.value = false
}

async function checkKey() {
  formError.value = ''
  busy.value = true
  try {
    hostKey.value = await opsNodesApi.sshHostKey({ host: f.host.trim(), port: f.port })
    confirmed.value = false
  } catch (e) {
    formError.value = errorMessage(e)
  } finally {
    busy.value = false
  }
}

// Secrets leave the page with the request and are cleared right after.
function clearSecrets() {
  f.sshPassword = f.key = f.passphrase = f.sudoPassword = ''
  panelPassword.value = code.value = ''
}

async function install() {
  if (!hostKey.value) return
  formError.value = ''
  busy.value = true
  try {
    const res = await opsNodesApi.sshInstall({
      host: f.host.trim(),
      port: f.port,
      user: f.user.trim(),
      ssh_password: f.method === 'password' ? f.sshPassword : undefined,
      private_key: f.method === 'key' ? f.key : undefined,
      passphrase: f.method === 'key' && f.passphrase ? f.passphrase : undefined,
      sudo_password: !isRoot.value && f.sudoPassword ? f.sudoPassword : undefined,
      host_key: hostKey.value.fingerprint,
      join_token: props.token,
      domain: props.domain || undefined,
      password: panelPassword.value,
      totp_code: needsCode.value ? code.value.trim() : undefined,
    })
    clearSecrets()
    lines.value = []
    void poll(res.id)
  } catch (e) {
    const c = e instanceof ApiError ? e.code : ''
    formError.value = c === 'invalid_password' ? t('errors.invalid_password') : c === 'totp_invalid' ? t('errors.totp_invalid') : errorMessage(e)
  } finally {
    busy.value = false
  }
}

async function poll(id: string) {
  try {
    const j = await opsNodesApi.sshInstallStatus(id, lines.value.length)
    job.value = j
    if (j.lines.length) {
      lines.value.push(...j.lines)
      await nextTick()
      logEl.value?.scrollTo({ top: logEl.value.scrollHeight })
    }
    if (j.state === 'running' || (j.state === 'done' && !j.node_id)) timer = setTimeout(() => void poll(id), 1500)
  } catch {
    timer = setTimeout(() => void poll(id), 3000)
  }
}

const failure = computed(() => {
  const c = job.value?.error_code
  if (!c) return ''
  const key = `ops.nodes.ssh.err.${c}`
  return te(key) ? t(key) : t('ops.nodes.ssh.err.ssh_failed')
})

const inputCls =
  'h-11 w-full rounded-lg border border-input bg-card px-3 text-base outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 md:h-9 md:text-sm dark:bg-input/30'
</script>

<template>
  <section class="space-y-4 rounded-lg border p-4" :aria-label="t('ops.nodes.ssh.title')">
    <div class="flex items-center gap-2">
      <TerminalSquare class="size-4 text-muted-foreground" aria-hidden="true" />
      <h3 class="text-sm font-semibold">{{ t('ops.nodes.ssh.title') }}</h3>
    </div>

    <template v-if="!job">
      <p class="text-[13px] text-muted-foreground">{{ t('ops.nodes.ssh.intro') }}</p>
      <div class="grid gap-3 sm:grid-cols-[1fr_6rem_10rem]">
        <div class="flex flex-col gap-1.5">
          <label for="ssh-host" class="text-sm font-medium">{{ t('ops.nodes.ssh.host') }}</label>
          <input id="ssh-host" v-model="f.host" autocapitalize="off" spellcheck="false" placeholder="203.0.113.20" :class="inputCls" @input="resetKey" />
        </div>
        <div class="flex flex-col gap-1.5">
          <label for="ssh-port" class="text-sm font-medium">{{ t('ops.nodes.ssh.port') }}</label>
          <input id="ssh-port" v-model.number="f.port" type="number" min="1" max="65535" inputmode="numeric" :class="inputCls" @input="resetKey" />
        </div>
        <div class="flex flex-col gap-1.5">
          <label for="ssh-user" class="text-sm font-medium">{{ t('ops.nodes.ssh.user') }}</label>
          <input id="ssh-user" v-model="f.user" autocapitalize="off" spellcheck="false" autocomplete="off" :class="inputCls" />
        </div>
      </div>

      <fieldset class="flex flex-col gap-2">
        <legend class="mb-1 text-sm font-medium">{{ t('ops.nodes.ssh.method') }}</legend>
        <div class="flex gap-4 text-sm">
          <label class="flex items-center gap-2"><input v-model="f.method" type="radio" value="password" /> {{ t('ops.nodes.ssh.password') }}</label>
          <label class="flex items-center gap-2"><input v-model="f.method" type="radio" value="key" /> {{ t('ops.nodes.ssh.key') }}</label>
        </div>
        <input
          v-if="f.method === 'password'"
          v-model="f.sshPassword"
          type="password"
          autocomplete="off"
          :aria-label="t('ops.nodes.ssh.password')"
          :class="inputCls"
        />
        <template v-else>
          <textarea
            v-model="f.key"
            rows="4"
            spellcheck="false"
            autocomplete="off"
            :aria-label="t('ops.nodes.ssh.key')"
            :placeholder="keyPlaceholder"
            class="w-full rounded-lg border border-input bg-card px-3 py-2 font-mono text-xs outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 dark:bg-input/30"
          />
          <input v-model="f.passphrase" type="password" autocomplete="off" :placeholder="t('ops.nodes.ssh.passphrase')" :aria-label="t('ops.nodes.ssh.passphrase')" :class="inputCls" />
        </template>
      </fieldset>

      <div v-if="!isRoot" class="flex flex-col gap-1.5">
        <label for="ssh-sudo" class="text-sm font-medium">{{ t('ops.nodes.ssh.sudo') }}</label>
        <input id="ssh-sudo" v-model="f.sudoPassword" type="password" autocomplete="off" aria-describedby="ssh-sudo-hint" :class="inputCls" />
        <p id="ssh-sudo-hint" class="text-[13px] text-muted-foreground">{{ t('ops.nodes.ssh.sudoHint') }}</p>
      </div>

      <Button v-if="!hostKey" variant="outline" :disabled="!canCheck || busy" @click="checkKey">
        <LoaderCircle v-if="busy" class="animate-spin" /><KeyRound v-else /> {{ t('ops.nodes.ssh.checkKey') }}
      </Button>

      <div v-else class="space-y-3 rounded-lg bg-muted p-3">
        <p class="text-sm">{{ t('ops.nodes.ssh.fingerprint', { type: hostKey.key_type }) }}</p>
        <p class="font-mono text-sm break-all">{{ hostKey.fingerprint }}</p>
        <p class="text-[13px] text-muted-foreground">{{ t('ops.nodes.ssh.fingerprintHint') }}</p>
        <label class="flex items-center gap-2 text-sm font-medium"><input v-model="confirmed" type="checkbox" /> {{ t('ops.nodes.ssh.confirmKey') }}</label>
      </div>

      <div v-if="hostKey && confirmed" class="grid gap-3 sm:grid-cols-2">
        <div class="flex flex-col gap-1.5">
          <label for="ssh-reauth" class="text-sm font-medium">{{ t('ops.nodes.ssh.reauth') }}</label>
          <input id="ssh-reauth" v-model="panelPassword" type="password" autocomplete="current-password" :class="inputCls" />
        </div>
        <div v-if="needsCode" class="flex flex-col gap-1.5">
          <label for="ssh-code" class="text-sm font-medium">{{ t('ops.profile.twofa.codeOrRecovery') }}</label>
          <input id="ssh-code" v-model="code" autocomplete="one-time-code" autocapitalize="off" spellcheck="false" :class="[inputCls, 'font-mono']" />
        </div>
      </div>

      <p v-if="formError" role="alert" class="rounded-lg bg-destructive/10 px-3 py-2.5 text-sm text-destructive">{{ formError }}</p>
      <p class="text-[13px] text-muted-foreground">{{ t('ops.nodes.ssh.never') }}</p>
      <Button v-if="hostKey" :disabled="!canInstall || busy" @click="install">
        <LoaderCircle v-if="busy" class="animate-spin" /><TerminalSquare v-else /> {{ t(role !== 'node' ? 'ops.nodes.ssh.installProxy' : 'ops.nodes.ssh.install') }}
      </Button>
    </template>

    <template v-else>
      <p v-if="job.state === 'running'" class="flex items-center gap-2 text-sm" role="status">
        <LoaderCircle class="size-4 animate-spin" /> {{ t('ops.nodes.ssh.running', { host: job.host }) }}
      </p>
      <p v-else-if="job.state === 'done'" class="flex items-center gap-2 text-sm" role="status">
        <CircleCheck class="size-4 text-success" /> {{ t('ops.nodes.ssh.done') }}
      </p>
      <p v-else class="flex items-center gap-2 text-sm text-destructive" role="alert">
        <CircleX class="size-4" /> {{ failure }}
      </p>
      <pre
        ref="logEl"
        class="max-h-72 overflow-auto rounded-lg bg-muted p-3 font-mono text-xs whitespace-pre-wrap"
        aria-live="polite"
        :aria-label="t('ops.nodes.ssh.log')"
      >{{ lines.join('\n') }}</pre>
      <Button v-if="job.state === 'failed'" variant="outline" @click="job = null">{{ t('ops.nodes.ssh.retry') }}</Button>
    </template>
  </section>
</template>
