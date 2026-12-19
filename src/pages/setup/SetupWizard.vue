<script setup lang="ts">
import { ArrowLeft, ArrowRight, BadgeCheck, Check, Cloud, Database, ExternalLink, HardDrive, LoaderCircle, Lock, PartyPopper, RotateCw, Server, Shield, SkipForward, Timer } from '@lucide/vue'
import { useQuery } from '@tanstack/vue-query'
import { useForm } from 'vee-validate'
import { computed, nextTick, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { RouterLink, useRouter } from 'vue-router'
import { z } from 'zod'
import { ApiError } from '@/api/client'
import { errorMessage } from '@/api/errors'
import { GET_LICENSE_URL, LICENSE_KEY, settingsApi } from '@/api/ops'
import { setupApi } from '@/api/setup'
import type { NodeCapacity, SetupCloudflare, SetupRequest } from '@/api/types'
import PreferenceMenus from '@/components/app/PreferenceMenus.vue'
import BrandLogo from '@/components/brand/BrandLogo.vue'
import FormInput from '@/components/form/FormInput.vue'
import PortSpeedInput from '@/components/common/PortSpeedInput.vue'
import FormSelect from '@/components/form/FormSelect.vue'
import { Button } from '@/components/ui/button'
import { LOCALES, setLocale, type Locale } from '@/i18n'
import { msg, zodForm } from '@/lib/zod-form'
import { markSetupDone } from '@/router'
import { DEMO, useAuthStore } from '@/stores/auth'
import CapacitySummary from '@/components/common/CapacitySummary.vue'
import ManagedServicesTips from './ManagedServicesTips.vue'
import ProvisionStep from './ProvisionStep.vue'
import SetupCloudflareStep from './SetupCloudflareStep.vue'
import DomainsPlanCard from '@/pages/domains/DomainsPlanCard.vue'
import YourLinks from '@/pages/domains/YourLinks.vue'

/**
 * First-run wizard. One form across all steps, each step validates only its own fields.
 * GET /setup/status gives environment checks, POST /setup/complete sends everything at once and signs the
 * new admin in. Cloudflare is required (the server enforces it too): the Cloudflare step must pass its test
 * before Finish, and /setup/complete writes the DNS records, saves the token and starts the certificate.
 */
const { t, te, locale } = useI18n()
const router = useRouter()
const auth = useAuthStore()

const STEPS = ['locale', 'welcome', 'capacity', 'server', 'admin', 'domain', 'node', 'cloudflare', 'security', 'domains', 'done'] as const
type Step = (typeof STEPS)[number]
const index = ref(0)
const step = computed<Step>(() => STEPS[index.value] ?? 'welcome')
const heading = ref<HTMLElement | null>(null)

const status = useQuery({ queryKey: ['setup-status'], queryFn: setupApi.status, enabled: !DEMO, meta: { silent: true } })

const schema = z
  .object({
    setup_code: z.string().trim().optional(),
    admin: z.object({
      username: z
        .string()
        .trim()
        .min(10, msg('validation.minLength', { min: 10 }))
        .max(64, msg('content.validation.maxLength', { max: 64 }))
        .regex(/^[a-z0-9._-]+$/i, 'validation.username'),
      email: z.union([z.literal(''), z.email('validation.email')]).optional(),
      password: z.string().min(10, msg('validation.minLength', { min: 10 })),
      confirm: z.string(),
    }),
    locale: z.string(),
    license_key: z.string().trim().optional(),
    timezone: z.string().min(1, 'validation.required'),
    domain: z.object({
      server_name: z.string().trim().min(1, 'validation.required'),
    }),
    first_node: z.object({ mode: z.enum(['local', 'later']) }),
    // Install steps (setup helper). The server checks these values again.
    server: z.object({
      db: z.enum(['local', 'external']),
      db_url: z.string().trim().optional(),
      db_direct_url: z.string().trim().optional(),
      pgbouncer: z.boolean().optional(),
      redis: z.enum(['local', 'external']),
      redis_addr: z.string().trim().optional(),
      redis_user: z.string().trim().optional(),
      redis_password: z.string().optional(),
      redis_tls: z.boolean().optional(),
    }),
    security: z.enum(['on', 'skip']),
    // Checked by the server through the step's test button, not here.
    cloudflare: z
      .object({
        email: z.string().optional(),
        api_token: z.string().optional(),
        zone_id: z.string().optional(),
        panel_sub: z.string().optional(),
        panel_proxied: z.boolean().optional(),
        node_sub: z.string().optional(),
        node_proxied: z.boolean().optional(),
        ipv4: z.string().optional(),
        ipv6: z.string().optional(),
      })
      .optional(),
  })
  .superRefine((v, ctx) => {
    if (v.admin.password !== v.admin.confirm)
      ctx.addIssue({ code: 'custom', path: ['admin', 'confirm'], message: 'validation.passwordsMatch' })
    const key = v.license_key?.toUpperCase() ?? ''
    if (licenseRequired.value && !key) ctx.addIssue({ code: 'custom', path: ['license_key'], message: 'setup.license.keyRequired' })
    else if (key && !LICENSE_KEY.test(key)) ctx.addIssue({ code: 'custom', path: ['license_key'], message: 'setup.license.keyInvalid' })
  })

const browserTz = Intl.DateTimeFormat().resolvedOptions().timeZone
const { values, validateField, setFieldValue, setFieldError, handleSubmit, isSubmitting } = useForm({
  validationSchema: zodForm(schema),
  // Each step unmounts the previous step's fields. Without this their values are dropped before submit.
  keepValuesOnUnmount: true,
  initialValues: {
    setup_code: new URLSearchParams(location.search).get('code') ?? '',
    admin: { username: '', email: '', password: '', confirm: '' },
    locale: locale.value,
    license_key: '',
    timezone: browserTz,
    domain: { server_name: '' },
    first_node: { mode: 'local' as 'local' | 'later' },
    server: { db: 'local' as 'local' | 'external', db_url: '', db_direct_url: '', pgbouncer: false, redis: 'local' as 'local' | 'external', redis_addr: '', redis_user: '', redis_password: '', redis_tls: false },
    security: 'on' as 'on' | 'skip',
    cloudflare: { email: '', api_token: '', zone_id: '', panel_proxied: true, node_sub: 's1', node_proxied: true, ipv4: '', ipv6: '' },
  },
})

const codeRequired = computed(() => !DEMO && status.data.value?.code_required !== false)
// Right after install.sh there is no database yet: the "server" step installs it through the setup helper.
const bootstrap = computed(() => !DEMO && status.data.value?.mode === 'bootstrap')
const canProvision = computed(() => !DEMO && status.data.value?.provision_available === true)
const localInstalled = computed(() => DEMO || status.data.value?.local_node_available === true)
const localAvailable = computed(() => localInstalled.value || canProvision.value)
// Steps that must succeed before Continue (install steps run on this server).
const stepOk = ref({ server: false, node: false, security: false })
const domainsOk = ref(false)
const blocked = computed(
  () =>
    (step.value === 'server' && !stepOk.value.server) ||
    (step.value === 'node' && values.first_node?.mode === 'local' && !localInstalled.value && !stepOk.value.node) ||
    (step.value === 'security' && values.security === 'on' && !stepOk.value.security) ||
    // Leaving Cloudflare needs its test passed: the firewall step comes after it.
    (step.value === 'cloudflare' && lastStep.value !== 'cloudflare' && !canFinish.value) ||
    // Domains: save, then wait for the DNS check, so the links on the last step use the domains.
    (step.value === 'domains' && !DEMO && !domainsOk.value),
)
// Setup finishes on the firewall step, or on Cloudflare when this server cannot run install steps.
const lastStep = computed<Step>(() => (skipStep('security') ? 'cloudflare' : 'security'))
function skipStep(s: Step) {
  if (s === 'server') return !bootstrap.value
  if (s === 'capacity') return !canProvision.value
  if (s === 'security') return !canProvision.value
  return false
}
function serverParams() {
  const v = values.server
  return {
    db: v?.db === 'external' ? { url: v.db_url ?? '', direct_url: v.db_direct_url ?? '', pgbouncer: Boolean(v.pgbouncer) } : { url: '' },
    redis: v?.redis === 'external' ? { addr: v.redis_addr ?? '', user: v.redis_user ?? '', password: v.redis_password ?? '', tls: Boolean(v.redis_tls) } : { addr: '' },
  }
}
async function stepDone(k: 'server' | 'node' | 'security', ok: boolean) {
  stepOk.value[k] = ok
  if (ok) await status.refetch()
}
const onServerDone = (ok: boolean) => stepDone('server', ok)
// Keeps the install log on screen after the node comes up (status then says it is installed).
const nodeRan = ref(false)
const onNodeDone = (ok: boolean) => {
  nodeRan.value = true
  void stepDone('node', ok)
}
const onSecurityDone = (ok: boolean) => stepDone('security', ok)
const securityParams = () => ({ firewall: true })
const capacity = ref<NodeCapacity | null>(null)
// The plan's port speed: counts in the capacity test and stays with the local node.
const portMbps = ref<number>()
const portParams = () => ({ port_mbps: portMbps.value })
function onCapacity(c: NodeCapacity) {
  capacity.value = c
}
// In the script: an @ inside a template attribute confuses the template type checker.
const dbPlaceholder = 'postgres://user:password@host:5432/bitstream?sslmode=require'
function onCheck(name: 'server.pgbouncer' | 'server.redis_tls', e: Event) {
  setFieldValue(name, (e.target as HTMLInputElement).checked)
}
// "Use this server" only works when the installer put a node on this machine.
// Wait for the status: before it loads, "not available" is only "not known yet".
watch(
  () => status.data.value,
  (d) => d && !localAvailable.value && setFieldValue('first_node.mode', 'later'),
  { immediate: true },
)

// Progress survives a reload or a closed tab. What was installed (database, Redis, node) the server
// already reports through the status; this keeps the step and the typed fields. Never passwords,
// tokens, database URLs or the setup code.
const SAVED = 'bs-setup-progress'
function saveProgress() {
  if (DEMO || index.value >= STEPS.indexOf('domains')) return
  const v = values
  localStorage.setItem(SAVED, JSON.stringify({
    step: step.value,
    stepOk: stepOk.value,
    values: {
      locale: v.locale, timezone: v.timezone, license_key: v.license_key, security: v.security,
      admin: { username: v.admin?.username, email: v.admin?.email },
      domain: v.domain, first_node: v.first_node,
      server: { db: v.server?.db, pgbouncer: v.server?.pgbouncer, redis: v.server?.redis, redis_addr: v.server?.redis_addr, redis_user: v.server?.redis_user, redis_tls: v.server?.redis_tls },
      cloudflare: { email: v.cloudflare?.email, panel_sub: v.cloudflare?.panel_sub, node_sub: v.cloudflare?.node_sub, panel_proxied: v.cloudflare?.panel_proxied, node_proxied: v.cloudflare?.node_proxied },
    },
  }))
}
// Restore once, when the status is known: it decides which steps are skipped.
let restored = false
watch(
  () => status.data.value,
  (d) => {
    if (!d || DEMO || restored) return
    restored = true
    if (d.setup_complete) return localStorage.removeItem(SAVED)
    let saved: { step?: Step; stepOk?: typeof stepOk.value; values?: Record<string, unknown> }
    try {
      saved = JSON.parse(localStorage.getItem(SAVED) ?? '')
    } catch {
      return
    }
    for (const [k, val] of Object.entries(saved.values ?? {})) {
      if (val && typeof val === 'object') for (const [k2, v2] of Object.entries(val)) if (v2 !== undefined) setFieldValue(`${k}.${k2}` as never, v2 as never)
      else if (val !== undefined) setFieldValue(k as never, val as never)
    }
    if (typeof saved.values?.locale === 'string' && LOCALES.some((l) => l.code === saved.values?.locale)) setLocale(saved.values.locale as Locale)
    Object.assign(stepOk.value, saved.stepOk)
    let i = Math.min(Math.max(0, STEPS.indexOf(saved.step ?? 'locale')), STEPS.indexOf(lastStep.value))
    // Without the code (it is not saved) resume on Welcome, where the field is.
    if (codeRequired.value && !values.setup_code && i > STEPS.indexOf('welcome')) i = STEPS.indexOf('welcome')
    while (i > 0 && i < STEPS.length - 1 && skipStep(STEPS[i]!)) i++
    index.value = i
  },
  { immediate: true },
)
// Saved only after the restore, so an empty form never overwrites the saved one.
watch([index, () => values], () => restored && saveProgress(), { deep: true })

const cfRequired = computed(() => !DEMO && status.data.value?.cloudflare_required !== false)
// The free license is activated when setup finishes (off only with BS_LICENSE_SKIP in test labs).
const licenseRequired = computed(() => !DEMO && status.data.value?.license_required !== false)
// The key comes only from our site; the panel address is pre-filled there.
const getLicenseHref = `${GET_LICENSE_URL}?panel=${encodeURIComponent(location.host)}`
const cfReady = ref(false)
const cfStep = ref<{ block: () => SetupCloudflare; showError: (e: unknown) => void; zoneName: string } | null>(null)
const cfSent = ref(false)
// Domains step (after Finish, signed in): suggested admin panel host.
const panelHost = ref('')
// and the client API host: the domain itself (example.com), the default address of the apps.
const clientHost = ref('')
const cfZone = ref('')
const canFinish = computed(() => cfReady.value || !cfRequired.value)
// The tested Cloudflare block, kept when the wizard moves on to the firewall step.
const cfBlock = ref<SetupCloudflare | undefined>()

// In setup mode the database is not installed yet: that is the next step, not an error.
const failedChecks = computed(() => (bootstrap.value ? [] : (status.data.value?.checks.filter((c) => !c.ok) ?? [])))

const fieldsByStep: Partial<Record<Step, string[]>> = {
  admin: ['admin.username', 'admin.email', 'admin.password', 'admin.confirm'],
  locale: ['timezone'],
  domain: ['domain.server_name'],
}

const timezones = computed(() =>
  (typeof Intl.supportedValuesOf === 'function' ? Intl.supportedValuesOf('timeZone') : [browserTz]).map((z) => ({
    value: z,
    label: z.replaceAll('_', ' '),
  })),
)

const submitError = ref('')

const checking = ref(false)
/** Check the setup code now, so a wrong one fails here and not after four more screens. */
async function codeOk(): Promise<boolean> {
  if (!codeRequired.value) return true
  const code = values.setup_code?.trim()
  if (!code) {
    setFieldError('setup_code', 'validation.required')
    return false
  }
  checking.value = true
  try {
    await setupApi.checkCode(code)
    return true
  } catch (e) {
    // Field errors are i18n keys.
    const code = e instanceof ApiError ? (e.code === 'setup_code_required' ? 'setup_code_wrong' : e.status === 0 ? 'network_error' : e.code) : ''
    setFieldError('setup_code', te(`errors.${code}`) ? `errors.${code}` : 'errors.unknown')
    return false
  } finally {
    checking.value = false
  }
}

async function go(delta: number) {
  if (delta > 0) {
    if (step.value === 'welcome' && !(await codeOk())) return
    const names = fieldsByStep[step.value] ?? []
    const results = await Promise.all(names.map((n) => validateField(n as never)))
    if (results.some((r) => !r.valid)) return
  }
  if (step.value === 'cloudflare') {
    cfBlock.value = cfReady.value ? cfStep.value?.block() : undefined
    cfZone.value = cfStep.value?.zoneName ?? ''
  }
  let i = Math.min(STEPS.length - 1, Math.max(0, index.value + delta))
  while (i > 0 && i < STEPS.length - 1 && skipStep(STEPS[i]!)) i += delta > 0 ? 1 : -1
  index.value = i
  await nextTick()
  heading.value?.focus()
}

const finish = handleSubmit(async (v) => {
  submitError.value = ''
  try {
    if (DEMO) await auth.login(v.admin.username, 'demo')
    else {
      // Test labs (BS_SETUP_SKIP_CLOUDFLARE) may finish without Cloudflare; then the panel keeps this address.
      if (step.value === 'cloudflare') {
        cfBlock.value = cfReady.value ? cfStep.value?.block() : undefined
        cfZone.value = cfStep.value?.zoneName ?? ''
      }
      const cloudflare = cfBlock.value
      auth.start(
        await setupApi.complete(
          {
            admin: { username: v.admin.username, email: v.admin.email || null, password: v.admin.password },
            server_name: v.domain.server_name,
            panel_url: cloudflare ? undefined : location.origin,
            locale: v.locale as Locale,
            timezone: v.timezone,
            local_node: v.first_node.mode === 'local',
            license_key: v.license_key?.trim().toUpperCase() || undefined,
            cloudflare: cloudflare as SetupRequest['cloudflare'],
          },
          v.setup_code,
        ),
      )
      cfSent.value = Boolean(cloudflare)
      panelHost.value = cloudflare?.panel_domain ?? (location.hostname.includes('.') ? location.hostname : '')
      clientHost.value = cloudflare ? cfZone.value : ''
    }
    markSetupDone()
    localStorage.removeItem(SAVED)
    await go(1)
  } catch (e) {
    if (e instanceof ApiError && e.code === 'setup_code_required') {
      // Missing or wrong code: send them back to the first step, where the field is.
      index.value = STEPS.indexOf('welcome')
      await nextTick()
      setFieldError('setup_code', 'errors.setup_code_wrong')
      return
    }
    if (e instanceof ApiError && e.code === 'validation_failed' && cfBlock.value) {
      // A Cloudflare field: back to that step, which shows the error on the field.
      index.value = STEPS.indexOf('cloudflare')
      await nextTick()
      cfStep.value?.showError(e)
      return
    }
    if (e instanceof ApiError && e.code.startsWith('license_')) {
      // The key field is on the Cloudflare step.
      index.value = STEPS.indexOf('cloudflare')
      await nextTick()
      setFieldError('license_key', errorMessage(e))
      return
    }
    submitError.value = errorMessage(e)
  }
})

// Done screen: the panel certificate is issued in the background; show how it goes.
const certs = useQuery({
  queryKey: ['setup-certificates'],
  queryFn: settingsApi.certificates,
  enabled: computed(() => step.value === 'done' && cfSent.value),
  refetchInterval: (q) => (q.state.data?.some((c) => c.status === 'issuing' || c.status === 'pending') ? 5000 : false),
  meta: { silent: true },
})
// A failed certificate is almost always a domain that does not point here yet (DNS still
// propagating). The panel keeps working by IP; the owner can try again once DNS is ready.
const certFailed = computed(() => certs.data.value?.some((c) => c.status === 'failed') ?? false)
const retrying = ref(false)
async function retryCerts() {
  retrying.value = true
  try {
    await Promise.allSettled((certs.data.value ?? []).filter((c) => c.status === 'failed' && c.id != null).map((c) => settingsApi.renewCertificate(c.id!)))
    await certs.refetch()
  } finally {
    retrying.value = false
  }
}

function pickLocale(code: Locale) {
  setFieldValue('locale', code)
  setLocale(code)
}

const dbOptions = [
  { value: 'local', icon: HardDrive },
  { value: 'external', icon: Cloud },
] as const

const securityOptions = [
  { value: 'on', icon: Shield },
  { value: 'skip', icon: SkipForward },
] as const

const nodeOptions = [
  { value: 'local', icon: Server },
  { value: 'later', icon: Timer },
] as const

const nextSteps = [
  { key: 'channels', to: '/streams/new' },
  { key: 'line', to: '/lines/new' },
  { key: 'epg', to: '/epg' },
  { key: 'reseller', to: '/resellers' },
  { key: 'backups', to: '/backups' },
] as const

const cardBase =
  'flex w-full items-start gap-3 rounded-xl border p-4 text-left transition-colors hover:border-primary/40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring'
</script>

<template>
  <div class="flex min-h-dvh flex-col bg-background">
    <header class="flex items-center justify-between border-b px-4 py-3 sm:px-8">
      <BrandLogo size="sm" />
      <div class="flex items-center"><PreferenceMenus /></div>
    </header>

    <div class="mx-auto grid w-full max-w-5xl flex-1 content-start gap-8 px-4 py-8 sm:px-8 lg:grid-cols-[220px_1fr] lg:py-14">
      <!-- Steps -->
      <nav :aria-label="t('setup.progress')">
        <p class="mb-3 text-xs font-medium text-muted-foreground lg:hidden">
          {{ t('setup.stepOf', { step: index + 1, total: STEPS.length }) }} · {{ t(`setup.steps.${step}`) }}
        </p>
        <div class="h-1 overflow-hidden rounded-full bg-muted lg:hidden" aria-hidden="true">
          <div class="h-full rounded-full bg-primary transition-[width]" :style="{ width: `${((index + 1) / STEPS.length) * 100}%` }" />
        </div>
        <ol class="hidden flex-col gap-1 lg:flex">
          <li
            v-for="(s, i) in STEPS"
            :key="s"
            :aria-current="i === index ? 'step' : undefined"
            :class="[
              'flex items-center gap-3 rounded-lg px-2 py-2 text-sm',
              i === index ? 'bg-accent font-medium text-accent-foreground' : i < index ? 'text-foreground' : 'text-muted-foreground',
            ]"
          >
            <span
              :class="[
                'grid size-6 shrink-0 place-items-center rounded-full text-xs font-semibold tabular',
                i < index ? 'bg-primary text-primary-foreground' : i === index ? 'border-2 border-primary text-primary' : 'border text-muted-foreground',
              ]"
            >
              <Check v-if="i < index" class="size-3.5" aria-hidden="true" />
              <template v-else>{{ i + 1 }}</template>
            </span>
            {{ t(`setup.steps.${s}`) }}
            <span v-if="i < index" class="sr-only">({{ t('setup.completed') }})</span>
          </li>
        </ol>
      </nav>

      <!-- Step content -->
      <section class="max-w-xl">
        <form novalidate @submit.prevent="step === lastStep ? canFinish && finish() : go(1)">
          <h1 ref="heading" tabindex="-1" class="text-2xl font-semibold tracking-[-0.02em] outline-none">
            {{ t(`setup.${step}.title`) }}
          </h1>
          <p class="mt-2 text-sm text-muted-foreground">{{ t(`setup.${step}.body`, { name: values.admin?.username }) }}</p>

          <div class="mt-8 flex flex-col gap-5">
            <template v-if="step === 'welcome'">
              <ul class="flex flex-col gap-3 text-sm">
                <li
                  v-for="k in (canProvision ? ['server', 'admin', 'domain', 'node', 'cloudflare', 'security'] : ['admin', 'domain', 'node', 'cloudflare'])"
                  :key="k"
                  class="flex items-start gap-3"
                >
                  <span class="mt-0.5 grid size-5 shrink-0 place-items-center rounded-full bg-accent text-accent-foreground">
                    <Check class="size-3" aria-hidden="true" />
                  </span>
                  {{ t(`setup.welcome.points.${k}`) }}
                </li>
              </ul>
              <p class="text-sm text-muted-foreground">{{ t('setup.welcome.time') }} {{ t('setup.welcome.cloudflareReady') }}</p>
              <FormInput
                v-if="codeRequired"
                name="setup_code"
                :label="t('setup.welcome.code')"
                :description="t('setup.welcome.codeHint')"
                :placeholder="t('setup.welcome.codePlaceholder')"
                autocomplete="one-time-code"
                autocapitalize="characters"
                spellcheck="false"
                plain
              />
              <p v-else class="rounded-lg bg-accent/50 px-3 py-2.5 text-sm">{{ t('setup.welcome.codeNotNeeded') }}</p>
              <div v-if="failedChecks.length" role="alert" class="rounded-lg bg-destructive/10 px-3 py-2.5 text-sm text-destructive">
                <p class="font-medium">{{ t('setup.welcome.checksFailed') }}</p>
                <ul class="mt-1 list-disc pl-5">
                  <li v-for="c in failedChecks" :key="c.name">{{ t(`setup.welcome.checks.${c.name}`) }}</li>
                </ul>
              </div>
              <ManagedServicesTips />
            </template>

            <template v-else-if="step === 'capacity'">
              <p class="text-sm text-muted-foreground">{{ t('setup.capacity.what') }}</p>
              <PortSpeedInput v-model="portMbps" />
              <ProvisionStep action="assess" :code="values.setup_code" :label="t('setup.run.assess')" :params="portParams" @capacity="onCapacity" />
              <CapacitySummary v-if="capacity" :capacity="capacity" />
            </template>

            <template v-else-if="step === 'server'">
              <fieldset class="flex flex-col gap-2">
                <legend class="mb-2 flex items-center gap-2 text-sm font-medium"><Database class="size-4" aria-hidden="true" /> {{ t('setup.server.db.title') }}</legend>
                <button
                  v-for="o in dbOptions"
                  :key="o.value"
                  type="button"
                  role="radio"
                  :aria-checked="values.server?.db === o.value"
                  :disabled="stepOk.server"
                  :class="[cardBase, values.server?.db === o.value && 'border-primary bg-accent/50', 'disabled:cursor-not-allowed disabled:opacity-60']"
                  @click="setFieldValue('server.db', o.value)"
                >
                  <component :is="o.icon" class="mt-0.5 size-5 shrink-0 text-primary" aria-hidden="true" />
                  <span>
                    <span class="block text-sm font-medium">{{ t(`setup.server.db.${o.value}.title`) }}</span>
                    <span class="mt-0.5 block text-[13px] text-muted-foreground">{{ t(`setup.server.db.${o.value}.body`) }}</span>
                  </span>
                </button>
              </fieldset>
              <template v-if="values.server?.db === 'external'">
                <FormInput name="server.db_url" :label="t('setup.server.db.url')" :description="t('setup.server.db.urlHint')" :placeholder="dbPlaceholder" autocomplete="off" spellcheck="false" plain />
                <FormInput name="server.db_direct_url" :label="t('setup.server.db.direct')" :description="t('setup.server.db.directHint')" autocomplete="off" spellcheck="false" plain />
                <label class="flex items-center gap-2 text-sm"><input type="checkbox" :checked="values.server?.pgbouncer" class="size-4 accent-primary" @change="onCheck('server.pgbouncer', $event)" /> {{ t('setup.server.db.pgbouncer') }}</label>
              </template>
              <fieldset class="flex flex-col gap-2">
                <legend class="mb-2 flex items-center gap-2 text-sm font-medium"><Server class="size-4" aria-hidden="true" /> {{ t('setup.server.redis.title') }}</legend>
                <button
                  v-for="o in dbOptions"
                  :key="o.value"
                  type="button"
                  role="radio"
                  :aria-checked="values.server?.redis === o.value"
                  :disabled="stepOk.server"
                  :class="[cardBase, values.server?.redis === o.value && 'border-primary bg-accent/50', 'disabled:cursor-not-allowed disabled:opacity-60']"
                  @click="setFieldValue('server.redis', o.value)"
                >
                  <component :is="o.icon" class="mt-0.5 size-5 shrink-0 text-primary" aria-hidden="true" />
                  <span>
                    <span class="block text-sm font-medium">{{ t(`setup.server.redis.${o.value}.title`) }}</span>
                    <span class="mt-0.5 block text-[13px] text-muted-foreground">{{ t(`setup.server.redis.${o.value}.body`) }}</span>
                  </span>
                </button>
              </fieldset>
              <template v-if="values.server?.redis === 'external'">
                <FormInput name="server.redis_addr" :label="t('setup.server.redis.addr')" placeholder="redis.example.com:6379" autocomplete="off" spellcheck="false" plain />
                <FormInput name="server.redis_user" :label="t('setup.server.redis.user')" autocomplete="off" spellcheck="false" plain />
                <FormInput name="server.redis_password" type="password" :label="t('setup.server.redis.password')" autocomplete="new-password" plain />
                <label class="flex items-center gap-2 text-sm"><input type="checkbox" class="size-4 accent-primary" :checked="values.server?.redis_tls" @change="onCheck('server.redis_tls', $event)" /> {{ t('setup.server.redis.tls') }}</label>
              </template>
              <p class="text-sm text-muted-foreground">{{ t('setup.server.what') }}</p>
              <ProvisionStep action="install" :params="serverParams" :code="values.setup_code" :label="t('setup.run.install')" @done="onServerDone" />
            </template>

            <template v-else-if="step === 'security'">
              <div class="flex flex-col gap-2" role="radiogroup" :aria-label="t('setup.security.title')">
                <button
                  v-for="o in securityOptions"
                  :key="o.value"
                  type="button"
                  role="radio"
                  :aria-checked="values.security === o.value"
                  :disabled="stepOk.security"
                  :class="[cardBase, values.security === o.value && 'border-primary bg-accent/50', 'disabled:cursor-not-allowed disabled:opacity-60']"
                  @click="setFieldValue('security', o.value)"
                >
                  <component :is="o.icon" class="mt-0.5 size-5 shrink-0 text-primary" aria-hidden="true" />
                  <span>
                    <span class="block text-sm font-medium">{{ t(`setup.security.${o.value}.title`) }}</span>
                    <span class="mt-0.5 block text-[13px] text-muted-foreground">{{ t(`setup.security.${o.value}.body`) }}</span>
                  </span>
                </button>
              </div>
              <ProvisionStep
                v-if="values.security === 'on'"
                action="security"
                :params="securityParams"
                :code="values.setup_code"
                :label="t('setup.run.security')"
                @done="onSecurityDone"
              />
            </template>

            <template v-else-if="step === 'admin'">
              <FormInput name="admin.username" :label="t('setup.admin.username')" :description="t('setup.admin.usernameHint')" autocomplete="username" plain />
              <FormInput
                name="admin.email"
                type="email"
                :label="t('setup.admin.email')"
                :description="t('setup.admin.emailHint')"
                autocomplete="email"
                inputmode="email"
                plain
              />
              <FormInput
                name="admin.password"
                type="password"
                :label="t('setup.admin.password')"
                :description="t('setup.admin.passwordHint')"
                autocomplete="new-password"
                reveal-untabbable
              />
              <FormInput name="admin.confirm" type="password" :label="t('setup.admin.confirm')" autocomplete="new-password" reveal-untabbable />
            </template>

            <template v-else-if="step === 'locale'">
              <fieldset>
                <legend class="mb-2 text-sm font-medium">{{ t('setup.locale.language') }}</legend>
                <div class="grid gap-2 sm:grid-cols-3">
                  <button
                    v-for="l in LOCALES"
                    :key="l.code"
                    type="button"
                    :lang="l.code"
                    :aria-pressed="values.locale === l.code"
                    :class="[cardBase, 'items-center justify-between', values.locale === l.code && 'border-primary bg-accent/50']"
                    @click="pickLocale(l.code)"
                  >
                    <span class="text-sm font-medium">{{ l.label }}</span>
                    <Check v-if="values.locale === l.code" class="size-4 text-primary" aria-hidden="true" />
                  </button>
                </div>
              </fieldset>
              <FormSelect name="timezone" :label="t('setup.locale.timezone')" :description="t('setup.locale.timezoneHint')" :options="timezones" />
            </template>

            <template v-else-if="step === 'domain'">
              <FormInput
                name="domain.server_name"
                :label="t('setup.domain.serverName')"
                :description="t('setup.domain.serverNameHint')"
                plain
              />
            </template>

            <template v-else-if="step === 'node'">
              <div class="flex flex-col gap-2" role="radiogroup" :aria-label="t('setup.node.title')">
                <button
                  v-for="o in nodeOptions"
                  :key="o.value"
                  type="button"
                  role="radio"
                  :aria-checked="values.first_node?.mode === o.value"
                  :disabled="o.value === 'local' && !localAvailable"
                  :class="[cardBase, values.first_node?.mode === o.value && 'border-primary bg-accent/50', 'disabled:cursor-not-allowed disabled:opacity-60']"
                  @click="setFieldValue('first_node.mode', o.value)"
                >
                  <component :is="o.icon" class="mt-0.5 size-5 shrink-0 text-primary" aria-hidden="true" />
                  <span>
                    <span class="block text-sm font-medium">{{ t(`setup.node.options.${o.value}.title`) }}</span>
                    <span class="mt-0.5 block text-[13px] text-muted-foreground">
                      {{ o.value === 'local' && !localAvailable ? t('setup.node.options.local.unavailable') : t(`setup.node.options.${o.value}.body`) }}
                    </span>
                  </span>
                </button>
              </div>
              <template v-if="values.first_node?.mode === 'local' && (!localInstalled || nodeRan) && canProvision">
                <p class="text-sm text-muted-foreground">{{ t('setup.node.options.local.install') }}</p>
                <ProvisionStep action="local_node" :code="values.setup_code" :label="t('setup.run.local_node')" :params="portParams" @done="onNodeDone" />
              </template>
            </template>

            <template v-else-if="step === 'cloudflare'">
              <SetupCloudflareStep
                ref="cfStep"
                v-model:ready="cfReady"
                :code="codeRequired ? values.setup_code?.trim() : undefined"
                :local-node="values.first_node?.mode === 'local'"
                :required="cfRequired"
              />
              <div v-if="licenseRequired" class="flex flex-col gap-3 rounded-lg border px-3 py-3 text-sm">
                <p class="flex items-start gap-2">
                  <BadgeCheck class="mt-0.5 size-4 shrink-0 text-primary" aria-hidden="true" />
                  <span>{{ t('setup.license.body') }}</span>
                </p>
                <a
                  :href="getLicenseHref"
                  target="_blank"
                  rel="noopener"
                  class="inline-flex w-fit items-center gap-1.5 font-medium text-primary underline-offset-4 hover:underline"
                >
                  {{ t('setup.license.get') }} <ExternalLink class="size-3.5" aria-hidden="true" />
                </a>
                <FormInput
                  name="license_key"
                  :label="t('setup.license.key')"
                  :description="t('setup.license.keyHint')"
                  placeholder="BSL-XXXXX-XXXXX-XXXXX-XXXXX"
                  autocomplete="off"
                  spellcheck="false"
                  class="font-mono"
                />
              </div>
            </template>

            <template v-else-if="step === 'domains'">
              <DomainsPlanCard v-if="!DEMO" :suggest-panel="panelHost" :suggest-client="clientHost" @verified="domainsOk = true" />
            </template>

            <template v-else-if="step === 'done'">
              <YourLinks v-if="!DEMO" />
              <div class="grid size-12 place-items-center rounded-full bg-accent text-accent-foreground">
                <PartyPopper class="size-6" aria-hidden="true" />
              </div>
              <p v-if="values.first_node?.mode === 'local'" class="rounded-lg bg-accent/50 px-3 py-2.5 text-sm">{{ t('setup.done.localNode') }}</p>
              <div v-if="cfSent" class="flex items-start gap-3 rounded-lg border px-3 py-2.5 text-sm" aria-live="polite">
                <Lock class="mt-0.5 size-4 shrink-0 text-primary" aria-hidden="true" />
                <div>
                  <p class="font-medium">{{ t('setup.cloudflare.cert.title') }}</p>
                  <ul class="mt-1 flex flex-col gap-1 text-muted-foreground">
                    <li v-for="c in certs.data.value ?? []" :key="c.id">
                      <span class="font-mono text-[13px] text-foreground">{{ c.domain }}</span>:
                      {{ te(`setup.cloudflare.cert.${c.status}`) ? t(`setup.cloudflare.cert.${c.status}`) : c.status }}
                    </li>
                    <li v-if="!certs.data.value?.length">{{ t('setup.cloudflare.cert.pending') }}</li>
                  </ul>
                  <template v-if="certFailed">
                    <p class="mt-3">{{ t('setup.cloudflare.cert.failedHint') }}</p>
                    <div class="mt-3 flex flex-wrap gap-2">
                      <Button type="button" variant="outline" :disabled="retrying" @click="retryCerts">
                        <LoaderCircle v-if="retrying" class="animate-spin" aria-hidden="true" /><RotateCw v-else aria-hidden="true" />
                        {{ t('setup.cloudflare.cert.retry') }}
                      </Button>
                      <Button type="button" @click="router.push('/welcome')">{{ t('setup.cloudflare.cert.useIp') }} <ArrowRight aria-hidden="true" /></Button>
                    </div>
                  </template>
                </div>
              </div>
              <div>
                <h2 class="text-sm font-medium">{{ t('setup.done.next') }}</h2>
                <ul class="mt-2 flex flex-col gap-2 text-sm">
                  <li v-for="n in nextSteps" :key="n.key" class="flex items-center gap-2">
                    <span class="size-1.5 rounded-full bg-primary" aria-hidden="true" />
                    <RouterLink :to="n.to" class="text-primary underline-offset-4 hover:underline">{{ t(`setup.done.items.${n.key}`) }}</RouterLink>
                  </li>
                </ul>
              </div>
            </template>
          </div>

          <!-- Finish errors: the last step may be Security, so they show here, on any step. -->
          <p v-if="submitError" role="alert" class="mt-6 rounded-lg bg-destructive/10 px-3 py-2.5 text-sm text-destructive">{{ submitError }}</p>
          <div class="mt-10 flex items-center justify-between gap-3 border-t pt-6">
            <Button v-if="index > 0 && step !== 'done' && step !== 'domains'" type="button" variant="ghost" size="lg" @click="go(-1)">
              <ArrowLeft aria-hidden="true" /> {{ t('common.back') }}
            </Button>
            <span v-else />
            <Button v-if="step === 'done'" type="button" size="lg" class="h-10 px-4" @click="router.push('/welcome')">
              {{ t('setup.done.signIn') }} <ArrowRight aria-hidden="true" />
            </Button>
            <Button v-else type="submit" size="lg" class="h-10 px-4" :disabled="isSubmitting || checking || blocked || (step === lastStep && !canFinish)">
              <LoaderCircle v-if="isSubmitting || checking" class="animate-spin" aria-hidden="true" />
              {{ step === 'welcome' ? t('setup.welcome.start') : step === lastStep ? t('setup.finish') : t('common.continue') }}
              <ArrowRight v-if="!isSubmitting && !checking" aria-hidden="true" />
            </Button>
          </div>
        </form>
      </section>
    </div>
  </div>
</template>
