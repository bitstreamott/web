<script setup lang="ts">
import { CircleAlert, CircleCheck, Globe, LoaderCircle, TriangleAlert } from '@lucide/vue'
import { useMutation, useQuery, useQueryClient } from '@tanstack/vue-query'
import { computed, reactive, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { toast } from 'vue-sonner'
import { ApiError } from '@/api/client'
import { domainsApi } from '@/api/domains'
import { settingsApi } from '@/api/ops'
import { errorMessage } from '@/api/errors'
import type { DomainCheck, DomainDnsChange, DomainIssue, DomainsPlan } from '@/api/types'
import QueryError from '@/components/common/QueryError.vue'
import PendingZones from './PendingZones.vue'
import SkeletonForm from '@/components/common/skeletons/SkeletonForm.vue'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from '@/components/ui/card'
import { Switch } from '@/components/ui/switch'

/**
 * Domains plan: which host serves the admin panel, admin API, reseller panel and client API.
 * Used in Settings > Domains and as a setup wizard step. Warnings come from the server and never block;
 * only setups that cannot work are refused on save (field codes in the 400 details).
 * `suggestPanel` fills the admin panel host on a fresh install (the wizard passes the Cloudflare panel domain),
 * `suggestClient` the client API host (the wizard passes the zone itself, like example.com).
 */
const props = defineProps<{ suggestPanel?: string; suggestClient?: string }>()
// verified: a DNS check finished (the setup wizard waits for it before Continue).
const emit = defineEmits<{ saved: []; verified: [] }>()
const { t, te } = useI18n()
const qc = useQueryClient()

const view = useQuery({ queryKey: ['domains'], queryFn: domainsApi.get, meta: { silent: true } })
// Suggestions come from the domains in Cloudflare: the zone of the panel first, then the others.
const cf = useQuery({ queryKey: ['cloudflare'], queryFn: settingsApi.cloudflare, meta: { silent: true } })
const cfZones = useQuery({
  queryKey: ['cloudflare-zones'],
  queryFn: settingsApi.cloudflareZones,
  enabled: computed(() => cf.data.value?.token_set ?? false),
  meta: { silent: true },
})
const zones = computed(() => {
  const all = [props.suggestClient, cf.data.value?.zone_name, ...(cfZones.data.value ?? []).map((z) => z.name)]
  return [...new Set(all.filter((z): z is string => Boolean(z)))]
})
const SUB: Record<(typeof FIELDS)[number], string> = { admin_panel: 'panel', admin_api: 'api', reseller_panel: 'reseller', client_api: '' }
const hostFor = (f: (typeof FIELDS)[number], zone: string) => (SUB[f] ? `${SUB[f]}.${zone}` : zone)
const placeholder = (f: (typeof FIELDS)[number]) => (zones.value[0] ? hostFor(f, zones.value[0]) : t(`domainsPlan.placeholders.${f}`))

// With domains from Cloudflare each host is picked as [subdomain] . [domain from the list]. "Other" types it freely.
type Field = (typeof FIELDS)[number]
const OPTIONAL: Field[] = ['admin_api', 'reseller_panel']
const OTHER = '*'
const typed = reactive(new Set<Field>())
/** The domain of the list that holds the host (longest first), '' when empty, OTHER when none does. */
function zoneOf(f: Field) {
  const h = plan[f].toLowerCase()
  if (!h) return ''
  const z = [...zones.value].sort((a, b) => b.length - a.length).find((z) => h === z || h.endsWith(`.${z}`))
  return z ?? OTHER
}
const listMode = (f: Field) => zones.value.length > 0 && !typed.has(f) && zoneOf(f) !== OTHER
const subOf = (f: Field) => {
  const z = zoneOf(f)
  return z && z !== OTHER ? plan[f].slice(0, Math.max(0, plan[f].length - z.length - 1)) : ''
}
function setSub(f: Field, v: string) {
  const z = zoneOf(f)
  if (!z || z === OTHER) return
  const sub = v.trim().toLowerCase().replace(/^\.+|\.+$/g, '')
  plan[f] = sub ? `${sub}.${z}` : z
}
function setZone(f: Field, z: string) {
  if (z === OTHER) return typed.add(f)
  if (!z) return (plan[f] = '')
  const cur = zoneOf(f)
  const sub = cur && cur !== OTHER ? subOf(f) : SUB[f]
  plan[f] = sub ? `${sub}.${z}` : z
}
function useList(f: Field) {
  typed.delete(f)
  if (zoneOf(f) === OTHER) plan[f] = ''
}
const plan = reactive<DomainsPlan>({
  admin_panel: '',
  admin_api: '',
  reseller_panel: '',
  client_api: '',
  panel_hosting: 'control',
  client_api_on_admin_hosts: false,
  admin_proxied: true,
  client_proxied: true,
})
watch(
  () => view.data.value,
  (v) => {
    if (!v) return
    Object.assign(plan, v.plan)
    if (!plan.admin_panel && props.suggestPanel) plan.admin_panel = props.suggestPanel
    if (!plan.client_api && props.suggestClient) plan.client_api = props.suggestClient
  },
  { immediate: true },
)

const fieldErrors = ref<Record<string, string>>({})
const issue = (i: DomainIssue) =>
  te(`domainsPlan.issues.${i.code}`) ? t(`domainsPlan.issues.${i.code}`, { hosts: i.hosts.join(', ') }) : i.code

// Domains just added to Cloudflare by the last save, waiting for their name servers.
const pending = ref<{ name: string; name_servers: string[] }[]>([])
const save = useMutation({
  // Cloudflare first: a refused key or a domain it will not add stops the save, with the reason.
  mutationFn: async () => {
    const hosts = FIELDS.map((f) => plan[f].trim()).filter(Boolean).map((host) => ({ host }))
    if (hosts.length) pending.value = (await settingsApi.cloudflarePrepare(hosts)).pending
    return domainsApi.save({ ...plan })
  },
  onSuccess: (v) => {
    fieldErrors.value = {}
    qc.setQueryData(['domains'], v)
    void qc.invalidateQueries({ queryKey: ['domain-links'] })
    toast.success(t('domainsPlan.saved'))
    emit('saved')
    // Confirm right away: with Cloudflare, write the records first, then check them.
    if (cf.data.value?.token_set) dns.mutate()
    else void confirmDns()
  },
  onError: (e) => {
    const fields = e instanceof ApiError ? (e.details as { fields?: Record<string, string> } | undefined)?.fields : undefined
    fieldErrors.value = fields ?? {}
    if (!fields) toast.error(errorMessage(e))
  },
})

const checks = ref<DomainCheck[] | null>(null)
const confirming = ref(false)
/** Checks the DNS of every saved domain. New records can take a few seconds: up to 4 tries, 5 s apart. */
async function confirmDns() {
  confirming.value = true
  try {
    for (let i = 0; i < 4; i++) {
      checks.value = await domainsApi.verify()
      if (checks.value.every((c) => c.status !== 'missing')) break
      await new Promise((r) => setTimeout(r, 5000))
    }
  } catch (e) {
    toast.error(errorMessage(e))
  } finally {
    confirming.value = false
    if (checks.value) emit('verified')
  }
}
const dnsResult = ref<DomainDnsChange[] | null>(null)
const dns = useMutation({
  mutationFn: () => domainsApi.dns(),
  onSuccess: (r) => {
    dnsResult.value = r
    toast.success(t('domainsPlan.dns.done', { count: r.filter((c) => c.result === 'synced').length }))
    void confirmDns()
  },
  onError: (e) => toast.error(errorMessage(e)),
})

const FIELDS = ['admin_panel', 'admin_api', 'reseller_panel', 'client_api'] as const
// Resellers sign in on the admin address. The reseller field stays only to clear an old value.
const savedReseller = computed(() => Boolean(view.data.value?.plan?.reseller_panel))
const visible = computed(() =>
  FIELDS.filter((f) => (f !== 'admin_api' || plan.panel_hosting === 'external') && (f !== 'reseller_panel' || savedReseller.value)),
)
const fieldError = (f: string) => {
  const code = fieldErrors.value[f]
  return code ? (te(`domainsPlan.errors.${code}`) ? t(`domainsPlan.errors.${code}`) : code) : ''
}
const statusIcon = { ok: CircleCheck, missing: CircleAlert, proxy_off: TriangleAlert, proxy_on: TriangleAlert } as const

const input =
  'h-11 w-full min-w-0 rounded-lg border border-input bg-card px-3 font-mono text-base outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 aria-invalid:border-destructive md:h-9 md:text-sm dark:bg-input/30'
</script>

<template>
  <QueryError v-if="view.error.value" :error="view.error.value" @retry="view.refetch()" />
  <SkeletonForm v-else-if="view.isPending.value" :fields="4" />
  <Card v-else>
    <CardHeader>
      <CardTitle class="flex items-center gap-2"><Globe class="size-4 text-muted-foreground" aria-hidden="true" /> {{ t('domainsPlan.title') }}</CardTitle>
      <CardDescription>{{ t('domainsPlan.subtitle') }}</CardDescription>
    </CardHeader>
    <CardContent class="flex flex-col gap-6">
      <!-- Recommended layout -->
      <div class="rounded-lg bg-accent/50 px-3 py-3 text-sm">
        <p class="font-medium">{{ t('domainsPlan.recommended.title') }}</p>
        <ul class="mt-1.5 flex list-disc flex-col gap-1 pl-5 text-muted-foreground">
          <li>{{ t('domainsPlan.recommended.min') }}</li>
          <li>{{ t('domainsPlan.recommended.ideal') }}</li>
          <li>{{ t('domainsPlan.recommended.proxy') }}</li>
        </ul>
      </div>

      <form id="domains-form" novalidate class="flex flex-col gap-5" @submit.prevent="save.mutate()">
        <fieldset class="flex flex-col gap-2">
          <legend class="mb-2 text-sm font-medium">{{ t('domainsPlan.hosting.label') }}</legend>
          <div class="grid gap-2 sm:grid-cols-2" role="radiogroup" :aria-label="t('domainsPlan.hosting.label')">
            <button
              v-for="h in ['control', 'external'] as const"
              :key="h"
              type="button"
              role="radio"
              :aria-checked="plan.panel_hosting === h"
              :class="[
                'rounded-xl border p-3 text-left transition-colors hover:border-primary/40 focus-visible:outline-2 focus-visible:outline-ring',
                plan.panel_hosting === h && 'border-primary bg-accent/50',
              ]"
              @click="plan.panel_hosting = h"
            >
              <span class="block text-sm font-medium">{{ t(`domainsPlan.hosting.${h}`) }}</span>
              <span class="mt-0.5 block text-[13px] text-muted-foreground">{{ t(`domainsPlan.hosting.${h}Hint`) }}</span>
            </button>
          </div>
        </fieldset>

        <div v-for="f in visible" :key="f" class="flex flex-col gap-1.5">
          <label :for="listMode(f) ? `dom-${f}-zone` : `dom-${f}`" class="text-sm font-medium">{{ t(`domainsPlan.fields.${f}`) }}</label>
          <div v-if="listMode(f)" class="flex flex-wrap items-center gap-1.5 sm:flex-nowrap">
            <input
              :id="`dom-${f}`"
              :value="subOf(f)"
              :disabled="!zoneOf(f)"
              :placeholder="SUB[f] || t('domainsPlan.pick.apex')"
              :aria-label="t('domainsPlan.pick.sub')"
              :aria-invalid="Boolean(fieldError(f))"
              :aria-describedby="`dom-${f}-hint`"
              autocapitalize="off"
              autocomplete="off"
              spellcheck="false"
              :class="[input, 'sm:w-44 disabled:opacity-50']"
              @change="setSub(f, ($event.target as HTMLInputElement).value)"
            />
            <span class="font-mono text-muted-foreground" aria-hidden="true">.</span>
            <select
              :id="`dom-${f}-zone`"
              :value="zoneOf(f)"
              :aria-describedby="`dom-${f}-hint`"
              :class="[input, 'flex-1 pr-2']"
              @change="setZone(f, ($event.target as HTMLSelectElement).value)"
            >
              <option value="" :disabled="!OPTIONAL.includes(f)">{{ OPTIONAL.includes(f) ? t('domainsPlan.pick.none') : t('domainsPlan.pick.choose') }}</option>
              <option v-for="z in zones" :key="z" :value="z">{{ z }}</option>
              <option :value="OTHER">{{ t('domainsPlan.pick.other') }}</option>
            </select>
          </div>
          <input
            v-else
            :id="`dom-${f}`"
            v-model.trim="plan[f]"
            :placeholder="placeholder(f)"
            :list="zones.length ? `dom-${f}-list` : undefined"
            :aria-invalid="Boolean(fieldError(f))"
            :aria-describedby="`dom-${f}-hint`"
            autocapitalize="off"
            autocomplete="off"
            spellcheck="false"
            inputmode="url"
            :class="input"
          />
          <datalist v-if="zones.length && !listMode(f)" :id="`dom-${f}-list`">
            <option v-for="z in zones" :key="z" :value="hostFor(f, z)" />
          </datalist>
          <button v-if="zones.length && !listMode(f)" type="button" class="self-start text-[13px] text-primary underline-offset-4 hover:underline" @click="useList(f)">
            {{ t('domainsPlan.pick.useList') }}
          </button>
          <p v-if="listMode(f) && plan[f]" class="font-mono text-[13px] text-muted-foreground">{{ plan[f] }}</p>
          <p :id="`dom-${f}-hint`" :class="['text-[13px]', fieldError(f) ? 'text-destructive' : 'text-muted-foreground']">
            {{ fieldError(f) || t(`domainsPlan.hints.${f}`) }}
          </p>
        </div>
        <p v-if="fieldError('panel_hosting') || fieldError('plan')" role="alert" class="text-sm text-destructive">
          {{ fieldError('panel_hosting') || fieldError('plan') }}
        </p>

        <div class="flex flex-col gap-3 border-t pt-5">
          <label v-for="s in ['admin_proxied', 'client_proxied'] as const" :key="s" class="flex items-start justify-between gap-4">
            <span>
              <span class="block text-sm font-medium">{{ t(`domainsPlan.switches.${s}`) }}</span>
              <span class="block text-[13px] text-muted-foreground">{{ t(`domainsPlan.switches.${s}Hint`) }}</span>
            </span>
            <Switch v-model="plan[s]" />
          </label>
        </div>
      </form>

      <!-- Streaming: the nodes' own domains, edited on each server. -->
      <div class="flex flex-col gap-1.5 border-t pt-5">
        <p class="text-sm font-medium">{{ t('domainsPlan.streaming.title') }}</p>
        <p class="text-[13px] text-muted-foreground">{{ t('domainsPlan.streaming.hint') }}</p>
        <ul v-if="view.data.value?.nodes.length" class="mt-1 flex flex-col gap-1 text-sm">
          <li v-for="n in view.data.value.nodes" :key="n.id">
            <span class="font-medium">{{ n.name }}</span>:
            <span class="font-mono text-[13px]">{{ n.hosts.join(', ') || t('domainsPlan.streaming.noDomain') }}</span>
          </li>
        </ul>
        <p v-else class="text-sm text-muted-foreground">{{ t('domainsPlan.streaming.none') }}</p>
      </div>

      <!-- Warnings (never blocking) -->
      <div v-if="view.data.value?.warnings.length" role="status" class="flex flex-col gap-2 rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-3 text-sm">
        <p class="flex items-center gap-2 font-medium"><TriangleAlert class="size-4" aria-hidden="true" /> {{ t('domainsPlan.warningsTitle') }}</p>
        <ul class="flex list-disc flex-col gap-1 pl-5">
          <li v-for="(w, i) in view.data.value.warnings" :key="i">{{ issue(w) }}</li>
        </ul>
      </div>

      <!-- DNS check -->
      <div v-if="checks" class="flex flex-col gap-2 border-t pt-5">
        <p class="flex items-center gap-2 text-sm font-medium">
          {{ t('domainsPlan.verify.title') }}
          <LoaderCircle v-if="confirming" class="size-4 animate-spin" aria-hidden="true" />
        </p>
        <p v-if="!checks.length" class="text-sm text-muted-foreground">{{ t('domainsPlan.nothingSaved') }}</p>
        <ul v-else class="flex flex-col gap-1.5 text-sm">
          <li v-for="c in checks" :key="c.host" class="flex items-start gap-2">
            <component :is="statusIcon[c.status]" :class="['mt-0.5 size-4 shrink-0', c.status === 'ok' ? 'text-primary' : 'text-amber-600']" aria-hidden="true" />
            <span>
              <span class="font-mono text-[13px]">{{ c.host }}</span>
              <span class="text-muted-foreground"> · {{ t(`domainsPlan.roles.${c.role}`) }}</span>
              <span class="block text-[13px] text-muted-foreground">{{ t(`domainsPlan.verify.${c.status === 'ok' && c.want === 'proxied' ? 'okProxied' : c.status}`, { ips: c.addresses.join(', ') }) }}</span>
            </span>
          </li>
        </ul>
      </div>
      <div v-if="dnsResult" class="flex flex-col gap-2 border-t pt-5">
        <p class="text-sm font-medium">{{ t('domainsPlan.dns.title') }}</p>
        <p v-if="!dnsResult.length" class="text-sm text-muted-foreground">{{ t('domainsPlan.nothingSaved') }}</p>
        <ul v-else class="flex flex-col gap-1 text-sm">
          <li v-for="c in dnsResult" :key="c.role + c.host">
            <template v-if="c.result === 'removed'">
              <TriangleAlert class="mr-1 inline size-4 text-amber-600" aria-hidden="true" />
              {{ t('domainsPlan.dns.redirectRemoved', { target: c.target || '?' }) }}
              <span class="block font-mono text-[12px] break-all text-muted-foreground">{{ c.host }}</span>
            </template>
            <template v-else-if="c.role === 'standard_ports'">
              <CircleCheck class="mr-1 inline size-4 text-primary" aria-hidden="true" />
              {{ t('domainsPlan.dns.standardPorts', { hosts: c.host }) }}
            </template>
            <template v-else>
              <span class="font-mono text-[13px]">{{ c.host }}</span>:
              {{ c.result === 'synced' ? t('domainsPlan.dns.synced') : t(`domainsPlan.dns.reasons.${c.reason ?? 'outside_zone'}`) }}
            </template>
          </li>
        </ul>
      </div>
    </CardContent>
    <CardContent v-if="pending.length" class="pt-0"><PendingZones :zones="pending" /></CardContent>
    <CardFooter class="flex flex-wrap justify-end gap-2">
      <Button variant="outline" class="h-10 md:h-9" :disabled="confirming" @click="confirmDns()">
        <LoaderCircle v-if="confirming" class="animate-spin" aria-hidden="true" /> {{ t('domainsPlan.verify.button') }}
      </Button>
      <Button type="submit" form="domains-form" class="h-10 md:h-9" :disabled="save.isPending.value">
        <LoaderCircle v-if="save.isPending.value" class="animate-spin" aria-hidden="true" /> {{ t('domainsPlan.save') }}
      </Button>
    </CardFooter>
  </Card>
</template>
