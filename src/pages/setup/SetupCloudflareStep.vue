<script setup lang="ts">
import { CircleCheck, ExternalLink, LoaderCircle, PlugZap, TriangleAlert } from '@lucide/vue'
import { useFormValues, useSetFieldError, useSetFieldValue } from 'vee-validate'
import { computed, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { ApiError } from '@/api/client'
import { errorMessage } from '@/api/errors'
import { setupApi } from '@/api/setup'
import type { SetupCloudflare, SetupCloudflareTest, SetupZones } from '@/api/types'
import FormInput from '@/components/form/FormInput.vue'
import FormSelect from '@/components/form/FormSelect.vue'
import FormSwitch from '@/components/form/FormSwitch.vue'
import { Button } from '@/components/ui/button'

/**
 * Cloudflare step of the setup wizard. Fields live in the wizard's form under `cloudflare.*`.
 * `ready` turns true only after POST /setup/cloudflare/test passes, and false again on any change.
 * The server checks everything again on /setup/complete; this step only gives early, clear errors.
 */
const props = defineProps<{ code?: string; localNode: boolean; required: boolean }>()
const ready = defineModel<boolean>('ready', { required: true })
const { t, te } = useI18n()

interface CfValues {
  email?: string
  api_token?: string
  zone_id?: string
  panel_sub?: string
  panel_proxied?: boolean
  node_sub?: string
  node_proxied?: boolean
  ipv4?: string
  ipv6?: string
}
const all = useFormValues<{ cloudflare?: CfValues }>()
const cf = computed<CfValues>(() => all.value.cloudflare ?? {})
// vee-validate setters are bound to one path each.
const setters = Object.fromEntries(
  ['email', 'api_token', 'zone_id', 'panel_sub', 'node_sub', 'ipv4', 'ipv6'].map((f) => {
    const name = `cloudflare.${f}`
    return [name, { value: useSetFieldValue<string>(name), error: useSetFieldError(name) }]
  }),
)
const setValue = (name: string, v: string) => setters[name]?.value(v)
const setError = (name: string, msg: string | undefined) => setters[name]?.error(msg)

const zones = ref<SetupZones['data']>([])
const loading = ref(false)
const testing = ref(false)
const result = ref<SetupCloudflareTest | null>(null)
const alert = ref('')
const changed = ref(false)

const zoneName = computed(() => zones.value.find((z) => z.id === cf.value.zone_id)?.name ?? '')
const host = (sub?: string) => {
  const s = (sub ?? '').trim().toLowerCase().replace(/\.$/, '')
  return s ? `${s}.${zoneName.value}` : zoneName.value
}
// Behind the proxy, Origin Rules take 443 to the panel's TLS port (2083 on new
// installs). The path keeps the access code this page was opened with.
const panelUrl = computed(() => {
  if (!zoneName.value) return ''
  const port = cf.value.panel_proxied === false ? ':2083' : ''
  return `https://${host(cf.value.panel_sub)}${port}${new URL(document.baseURI).pathname}`
})
const nodeHost = computed(() => (props.localNode && zoneName.value && cf.value.node_sub?.trim() ? host(cf.value.node_sub) : ''))

/** The SetupCloudflare block sent to /test and /complete. */
function block(): SetupCloudflare {
  const c = cf.value
  return {
    email: (c.email ?? '').trim(),
    api_token: (c.api_token ?? '').trim(),
    zone_id: c.zone_id ?? '',
    panel_domain: host(c.panel_sub),
    panel_proxied: c.panel_proxied !== false,
    node_domain: nodeHost.value || null,
    node_proxied: Boolean(nodeHost.value && c.node_proxied),
    ipv4: c.ipv4?.trim() || null,
    ipv6: c.ipv6?.trim() || null,
  }
}

const FIELD: Record<string, string> = {
  email: 'cloudflare.email',
  api_token: 'cloudflare.api_token',
  zone_id: 'cloudflare.zone_id',
  panel_domain: 'cloudflare.panel_sub',
  node_domain: 'cloudflare.node_sub',
  ipv4: 'cloudflare.ipv4',
  ipv6: 'cloudflare.ipv6',
}

/** Puts a server error on its field (validation_failed) or in the alert box. Also used by the wizard after /complete. */
function showError(e: unknown) {
  ready.value = false
  result.value = null
  const d = e instanceof ApiError && e.code === 'validation_failed' ? (e.details as { fields?: Record<string, string>; reasons?: Record<string, string> }) : null
  if (!d?.fields) {
    alert.value = errorMessage(e)
    return
  }
  for (const k of Object.keys(d.fields)) {
    const key = k.replace(/^cloudflare\./, '')
    const reason = d.reasons?.[k] ?? ''
    const msg = te(`setup.cloudflare.reasons.${reason}`) ? `setup.cloudflare.reasons.${reason}` : 'validation.invalid'
    setError(FIELD[key] ?? 'cloudflare.api_token', msg)
  }
  alert.value = t('setup.cloudflare.fixFields')
}

async function loadZones() {
  alert.value = ''
  const tok = (cf.value.api_token ?? '').trim()
  if (!tok) {
    setError('cloudflare.api_token', 'validation.required')
    return
  }
  loading.value = true
  try {
    const r = await setupApi.cloudflareZones(tok, (cf.value.email ?? '').trim(), props.code)
    zones.value = r.data
    setError('cloudflare.api_token', undefined)
    if (!r.data.some((z) => z.id === cf.value.zone_id)) setValue('cloudflare.zone_id', r.data.length === 1 ? r.data[0]!.id : '')
    if (!cf.value.ipv4 && r.public_ipv4) setValue('cloudflare.ipv4', r.public_ipv4)
    if (!cf.value.ipv6 && r.public_ipv6) setValue('cloudflare.ipv6', r.public_ipv6)
  } catch (e) {
    zones.value = []
    showError(e)
  } finally {
    loading.value = false
  }
}

async function test() {
  alert.value = ''
  for (const f of Object.values(FIELD)) setError(f, undefined)
  if (!zoneName.value) {
    if (zones.value.length) setError('cloudflare.zone_id', 'validation.required')
    else alert.value = t('setup.cloudflare.needZones')
    return
  }
  testing.value = true
  try {
    result.value = await setupApi.testCloudflare(block(), props.code)
    ready.value = true
    changed.value = false
  } catch (e) {
    showError(e)
  } finally {
    testing.value = false
  }
}

// Any change after a passed test needs a new test.
watch(
  () => JSON.stringify(cf.value),
  () => {
    if (ready.value || result.value) changed.value = true
    ready.value = false
    result.value = null
  },
)

onMounted(() => {
  ready.value = false
  if (!cf.value.panel_sub && cf.value.panel_sub !== '') setValue('cloudflare.panel_sub', t('setup.cloudflare.panelSubDefault'))
  // Streaming on its own name, not through the panel address (proxied, not for video).
  if (props.localNode && cf.value.node_sub === undefined) setValue('cloudflare.node_sub', 's1')
  // Coming back to this step: the zone list is not kept, load it again.
  if (cf.value.api_token?.trim()) void loadZones()
})

defineExpose({ block, showError, zoneName })
</script>

<template>
  <p v-if="!required" class="rounded-lg bg-accent/50 px-3 py-2.5 text-sm">{{ t('setup.cloudflare.skipped') }}</p>

  <section class="rounded-xl border bg-card p-4 text-sm" aria-labelledby="cf-guide">
    <h2 id="cf-guide" class="font-medium">{{ t('setup.cloudflare.guide.title') }}</h2>
    <ol class="mt-2 list-decimal space-y-1 pl-5 text-muted-foreground">
      <li v-for="s in ['s1', 's2', 's3', 's4', 's5']" :key="s">{{ t(`setup.cloudflare.guide.${s}`) }}</li>
    </ol>
    <a
      href="https://dash.cloudflare.com/profile/api-keys"
      target="_blank"
      rel="noopener noreferrer"
      class="mt-3 inline-flex items-center gap-1.5 break-all font-medium text-primary underline-offset-4 hover:underline"
    >
      {{ t('setup.cloudflare.guide.link') }} <ExternalLink class="size-3.5 shrink-0" aria-hidden="true" />
    </a>
  </section>

  <div class="flex flex-col gap-2">
    <FormInput name="cloudflare.email" type="email" :label="t('setup.cloudflare.email')" autocomplete="off" plain />
    <FormInput name="cloudflare.api_token" type="password" :label="t('setup.cloudflare.token')" :description="t('setup.cloudflare.tokenHint')" autocomplete="off" />
    <Button type="button" variant="outline" class="self-start" :disabled="loading" @click="loadZones">
      <LoaderCircle v-if="loading" class="animate-spin" aria-hidden="true" />
      {{ t('setup.cloudflare.loadZones') }}
    </Button>
  </div>

  <template v-if="zones.length">
    <FormSelect name="cloudflare.zone_id" :label="t('setup.cloudflare.zone')" :options="zones.map((z) => ({ value: z.id, label: z.name }))" />
    <FormInput
      name="cloudflare.panel_sub"
      :label="t('setup.cloudflare.panelSub')"
      :description="panelUrl ? t('setup.cloudflare.panelSubHint', { url: panelUrl }) : undefined"
      plain
    />
    <FormSwitch name="cloudflare.panel_proxied" :label="t('setup.cloudflare.panelProxied')" :description="t('setup.cloudflare.panelProxiedHint')" />
    <template v-if="localNode">
      <FormInput
        name="cloudflare.node_sub"
        :label="t('setup.cloudflare.nodeSub')"
        :description="nodeHost ? t('setup.cloudflare.nodeSubPreview', { url: nodeHost }) : t('setup.cloudflare.nodeSubHint')"
        placeholder="s1"
        plain
      />
      <template v-if="nodeHost">
        <FormSwitch name="cloudflare.node_proxied" :label="t('setup.cloudflare.nodeProxied')" :description="t('setup.cloudflare.nodeProxiedHint')" />
        <p v-if="cf.node_proxied" role="alert" class="flex gap-2 rounded-lg bg-warning/10 px-3 py-2.5 text-sm text-warning-foreground dark:text-warning">
          <TriangleAlert class="mt-0.5 size-4 shrink-0" aria-hidden="true" /> {{ t('setup.cloudflare.nodeProxiedWarn') }}
        </p>
      </template>
    </template>
    <FormInput name="cloudflare.ipv4" :label="t('setup.cloudflare.ipv4')" :description="t('setup.cloudflare.ipv4Hint')" inputmode="decimal" placeholder="203.0.113.10" plain />
    <FormInput name="cloudflare.ipv6" :label="t('setup.cloudflare.ipv6')" :description="t('setup.cloudflare.ipv6Hint')" plain />

    <Button type="button" variant="secondary" size="lg" class="h-10 self-start px-4" :disabled="testing" @click="test">
      <LoaderCircle v-if="testing" class="animate-spin" aria-hidden="true" />
      <PlugZap v-else aria-hidden="true" />
      {{ testing ? t('setup.cloudflare.testing') : t('setup.cloudflare.test') }}
    </Button>
  </template>

  <div aria-live="polite">
    <div v-if="result" class="rounded-lg bg-accent/50 px-3 py-2.5 text-sm">
      <p class="flex items-center gap-2 font-medium"><CircleCheck class="size-4 text-primary" aria-hidden="true" /> {{ t('setup.cloudflare.ok') }}</p>
      <ul class="mt-2 flex flex-col gap-1 font-mono text-[13px]">
        <li v-for="r in result.records" :key="r.name + r.type" class="break-all">
          {{ r.type }} {{ r.name }} → {{ r.content }}
          <span class="font-sans text-muted-foreground">({{ r.proxied ? t('setup.cloudflare.proxied') : t('setup.cloudflare.dnsOnly') }})</span>
        </li>
      </ul>
      <template v-if="result.remove.length">
        <p class="mt-3 flex items-center gap-2 font-medium text-amber-700 dark:text-amber-400">
          <TriangleAlert class="size-4" aria-hidden="true" /> {{ t('setup.cloudflare.willRemove', { n: result.remove.length }) }}
        </p>
        <ul class="mt-2 flex flex-col gap-1 font-mono text-[13px]">
          <li v-for="r in result.remove" :key="r.name + r.type + r.content" class="break-all">{{ r.type }} {{ r.name }} → {{ r.content }}</li>
        </ul>
        <p class="mt-2 text-[13px] text-muted-foreground">{{ t('setup.cloudflare.removeHint') }}</p>
      </template>
    </div>
    <p v-else-if="alert" role="alert" class="rounded-lg bg-destructive/10 px-3 py-2.5 text-sm text-destructive">{{ alert }}</p>
    <p v-else-if="required && zones.length" class="text-[13px] text-muted-foreground">
      {{ changed ? t('setup.cloudflare.changed') : t('setup.cloudflare.needTest') }}
    </p>
  </div>
</template>
