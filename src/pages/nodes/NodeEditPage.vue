<script setup lang="ts">
import { ArrowDown, ArrowLeft, ArrowUp, Plus, TriangleAlert, X } from '@lucide/vue'
import { useMutation, useQuery, useQueryClient } from '@tanstack/vue-query'
import { computed, reactive, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { RouterLink, useRoute, useRouter } from 'vue-router'
import { toast } from 'vue-sonner'
import { toastError } from '@/api/errors'
import { opsNodesApi } from '@/api/ops'
import type { Node, NodeUpdate } from '@/api/types'
import PageHeader from '@/components/common/PageHeader.vue'
import QueryError from '@/components/common/QueryError.vue'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Switch } from '@/components/ui/switch'
import { serverFieldErrors } from '@/pages/lines/lineForm'
import SkeletonForm from '@/components/common/skeletons/SkeletonForm.vue'
import ProxyBackendsPicker from './ProxyBackendsPicker.vue'

/** Full edit form for one server: domains, ports, capacity, routing rules, delivery and security. */
const { t, te } = useI18n()
const route = useRoute()
const router = useRouter()
const qc = useQueryClient()
const id = computed(() => Number(route.params.id))

const node = useQuery({ queryKey: computed(() => ['node', id.value]), queryFn: () => opsNodesApi.get(id.value), meta: { silent: true } })
const n = computed(() => node.data.value)
const name = computed(() => n.value?.name || n.value?.hostname || `#${id.value}`)

const lines = (v?: string[]) => (v ?? []).join('\n')
const split = (s: string) => s.split(/[\s,;]+/).map((x) => x.trim()).filter(Boolean)
const byLine = (s: string) => s.split('\n').map((x) => x.trim()).filter(Boolean)

function toForm(x: Node) {
  return {
    name: x.name ?? x.hostname,
    enabled: x.admin_status !== 'disabled',
    maintenance: x.admin_status === 'maintenance',
    notes: x.notes ?? '',
    domains: [...(x.domains?.length ? x.domains : x.public_host ? [x.public_host] : [])],
    random_domain: x.random_domain ?? false,
    domain_proxied: x.domain_proxied ?? false,
    https_only: x.https_only ?? false,
    public_ipv4: x.public_ipv4 ?? '',
    public_ipv6: x.public_ipv6 ?? '',
    internal_url: x.internal_url ?? '',
    http_port: x.http_port ?? 8090,
    https_port: x.https_port ?? 8091,
    extra_http_ports: (x.extra_http_ports ?? []).join(', '),
    extra_https_ports: (x.extra_https_ports ?? []).join(', '),
    max_clients: x.max_clients ?? 0,
    weight: x.weight ?? 100,
    guaranteed_mbps: x.guaranteed_mbps ?? 0,
    network_interface: x.network_interface || 'auto',
    geo_countries: (x.geo_countries ?? []).join(', '),
    geo_mode: x.geo_mode ?? 'preferred',
    isp_names: lines(x.isp_names),
    isp_mode: x.isp_mode ?? 'preferred',
    delivery_mode: x.delivery_mode ?? 'redirect',
    ffmpeg_version: x.ffmpeg_version || 'newest',
    whitelist: lines(x.whitelist),
    is_storage: x.is_storage,
    allow_internal_sources: x.allow_internal_sources,
    media_roots: lines(x.media_roots),
    archive_path: x.archive_path ?? '',
    archive_quota_gb: x.archive_quota_gb ?? 0,
    proxy_backends: [...(x.proxy_backends ?? [])],
    require_proxy: x.require_proxy ?? false,
  }
}
type Form = ReturnType<typeof toForm>
const form = reactive({} as Form)
let base = '' // JSON of the payload as loaded, to send only what changed
const errors = ref<Record<string, string>>({})
const newDomain = ref('')

watch(
  n,
  (x) => {
    if (!x || base) return
    Object.assign(form, toForm(x))
    base = JSON.stringify(payload())
  },
  { immediate: true },
)

function ports(field: 'extra_http_ports' | 'extra_https_ports') {
  const ps = split(form[field]).map(Number)
  if (ps.some((p) => !Number.isInteger(p))) errors.value[field] = 'x'
  return ps
}
/** The full update body built from the form. */
function payload(): Partial<NodeUpdate> {
  return {
    name: form.name.trim(),
    admin_status: !form.enabled ? 'disabled' : form.maintenance ? 'maintenance' : 'active',
    notes: form.notes,
    domains: form.domains,
    random_domain: form.random_domain,
    domain_proxied: form.domain_proxied,
    https_only: form.https_only,
    public_ipv4: form.public_ipv4.trim() || null,
    public_ipv6: form.public_ipv6.trim() || null,
    internal_url: form.internal_url.trim(),
    http_port: form.http_port,
    https_port: form.https_port,
    extra_http_ports: ports('extra_http_ports'),
    extra_https_ports: ports('extra_https_ports'),
    max_clients: form.max_clients,
    weight: form.weight,
    guaranteed_mbps: form.guaranteed_mbps,
    network_interface: form.network_interface === 'auto' ? '' : form.network_interface,
    geo_countries: split(form.geo_countries).map((c) => c.toUpperCase()),
    geo_mode: form.geo_mode,
    isp_names: byLine(form.isp_names),
    isp_mode: form.isp_mode,
    delivery_mode: form.delivery_mode,
    ffmpeg_version: form.ffmpeg_version === 'newest' ? '' : form.ffmpeg_version,
    whitelist: byLine(form.whitelist),
    is_storage: form.is_storage,
    allow_internal_sources: form.allow_internal_sources,
    media_roots: byLine(form.media_roots),
    archive_path: form.archive_path.trim(),
    archive_quota_gb: Number(form.archive_quota_gb) || 0,
    ...(n.value?.role === 'proxy' ? { proxy_backends: form.proxy_backends } : { require_proxy: form.require_proxy }),
  }
}
const proxyNames = useQuery({
  queryKey: ['nodes', { per_page: 200 }],
  queryFn: () => opsNodesApi.list({ per_page: 200 }),
  enabled: computed(() => !!n.value?.proxies?.length),
  meta: { silent: true },
})
const proxiesOf = computed(() =>
  (n.value?.proxies ?? []).map((pid) => {
    const p = proxyNames.data.value?.data.find((x) => x.id === pid)
    return p ? p.name || p.hostname : `#${pid}`
  }),
)
function changes() {
  const all = payload()
  const old = JSON.parse(base) as Record<string, unknown>
  return Object.fromEntries(Object.entries(all).filter(([k, v]) => JSON.stringify(v) !== JSON.stringify(old[k]))) as Partial<NodeUpdate>
}

const save = useMutation({
  mutationFn: (body: Partial<NodeUpdate>) => opsNodesApi.update(id.value, body),
  meta: { silent: true },
  onSuccess: (x) => {
    qc.setQueryData(['node', id.value], x)
    void qc.invalidateQueries({ queryKey: ['nodes'] })
    toast.success(t('ops.nodes.settings.saved', { name: x.name || x.hostname }))
    void router.push(`/nodes/${id.value}`)
  },
})
async function submit() {
  errors.value = {}
  const body = changes()
  if (Object.keys(errors.value).length) return toast.error(t('ops.nodes.edit.fix'))
  if (!Object.keys(body).length) return void router.push(`/nodes/${id.value}`)
  try {
    await save.mutateAsync(body)
  } catch (e) {
    const fields = serverFieldErrors(e)
    if (!fields) return toastError(e)
    errors.value = fields
    toast.error(t('ops.nodes.edit.fix'))
  }
}
// Server messages are English; each field has its own plain message in every language.
const err = (f: string) => (errors.value[f] ? (te(`ops.nodes.edit.errors.${f}`) ? t(`ops.nodes.edit.errors.${f}`) : t('validation.invalid')) : '')

function addDomain() {
  for (const d of split(newDomain.value)) if (!form.domains.includes(d)) form.domains.push(d)
  newDomain.value = ''
}
function move(i: number, by: number) {
  const d = form.domains.splice(i, 1)[0]
  if (d) form.domains.splice(i + by, 0, d)
}

const ifaces = computed(() => {
  const inv = n.value?.inventory?.interfaces
  const list = inv?.length ? inv : (n.value?.live?.interfaces ?? [])
  return list.filter((i) => i.name).map((i) => ({ name: i.name as string, speed: i.speed_mbps ?? 0 }))
})
const extraPorts = computed(() => [...split(form.extra_http_ports ?? ''), ...split(form.extra_https_ports ?? '')].join(','))

const input =
  'h-11 w-full rounded-lg border border-input bg-card px-3 text-base outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 aria-invalid:border-destructive md:h-9 md:text-sm dark:bg-input/30'
const area =
  'min-h-24 w-full rounded-lg border border-input bg-card px-3 py-2 font-mono text-base outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 aria-invalid:border-destructive md:text-sm dark:bg-input/30'
const hint = 'text-[13px] text-muted-foreground'
const bad = 'text-[13px] font-medium text-destructive'
</script>

<template>
  <QueryError v-if="node.isError.value && !n" :error="node.error.value" @retry="node.refetch()" />
  <template v-else>
    <PageHeader :title="n ? t('ops.nodes.edit.title', { name }) : ''" :description="t('ops.nodes.edit.subtitle')">
      <template #actions>
        <Button variant="outline" class="h-10 md:h-8" as-child>
          <RouterLink :to="`/nodes/${id}`"><ArrowLeft /> {{ t('ops.nodes.edit.back') }}</RouterLink>
        </Button>
      </template>
    </PageHeader>

    <SkeletonForm v-if="!n" :sections="3" :fields="4" :footer="false" />
    <form v-else class="grid max-w-4xl gap-5 pb-24" novalidate @submit.prevent="submit">
      <!-- General -->
      <Card>
        <CardHeader>
          <CardTitle><h2>{{ t('ops.nodes.edit.general') }}</h2></CardTitle>
          <CardDescription>{{ t('ops.nodes.edit.generalHint') }}</CardDescription>
        </CardHeader>
        <CardContent class="grid gap-4">
          <div class="flex flex-col gap-1.5">
            <label for="ne-name" class="text-sm font-medium">{{ t('ops.nodes.name') }}</label>
            <input id="ne-name" v-model="form.name" required maxlength="64" spellcheck="false" :aria-invalid="!!err('name')" :class="input" />
            <p v-if="err('name')" :class="bad">{{ err('name') }}</p>
          </div>
          <label class="flex items-start justify-between gap-4">
            <span>
              <span class="block text-sm font-medium">{{ t('ops.nodes.edit.enabled') }}</span>
              <span :class="['block', hint]">{{ t('ops.nodes.edit.enabledHint') }}</span>
            </span>
            <Switch v-model="form.enabled" />
          </label>
          <label class="flex items-start justify-between gap-4">
            <span>
              <span class="block text-sm font-medium">{{ t('ops.nodes.states.maintenance') }}</span>
              <span :class="['block', hint]">{{ t('ops.nodes.settings.maintenanceHint') }}</span>
            </span>
            <Switch v-model="form.maintenance" :disabled="!form.enabled" />
          </label>
          <div class="flex flex-col gap-1.5">
            <label for="ne-notes" class="text-sm font-medium">{{ t('ops.nodes.edit.notes') }}</label>
            <textarea id="ne-notes" v-model="form.notes" maxlength="4000" :placeholder="t('ops.nodes.edit.notesPlaceholder')" :class="[area, 'font-sans']" />
          </div>
        </CardContent>
      </Card>

      <!-- Proxy (XC_VM proxy servers) -->
      <Card>
        <CardHeader>
          <CardTitle><h2>{{ t('ops.nodes.proxy.card') }}</h2></CardTitle>
          <CardDescription>{{ n.role === 'proxy' ? t('ops.nodes.proxy.cardProxyHint') : t('ops.nodes.proxy.cardNodeHint') }}</CardDescription>
        </CardHeader>
        <CardContent class="grid gap-4">
          <ProxyBackendsPicker v-if="n.role === 'proxy'" v-model="form.proxy_backends" :self="n.id" :invalid="!!err('proxy_backends')" />
          <template v-else>
            <label class="flex items-start justify-between gap-4">
              <span>
                <span class="block text-sm font-medium">{{ t('ops.nodes.proxy.require') }}</span>
                <span :class="['block', hint]">{{ t('ops.nodes.proxy.requireHint') }}</span>
              </span>
              <Switch v-model="form.require_proxy" />
            </label>
            <p v-if="form.require_proxy && !proxiesOf.length" class="flex items-start gap-2 text-[13px] font-medium text-destructive">
              <TriangleAlert class="mt-0.5 size-4 shrink-0" /> {{ t('ops.nodes.proxy.noProxies') }}
            </p>
            <p v-else-if="proxiesOf.length" :class="hint">{{ t('ops.nodes.proxy.via', { names: proxiesOf.join(', ') }) }}</p>
          </template>
        </CardContent>
      </Card>

      <!-- Addresses and domains -->
      <Card>
        <CardHeader>
          <CardTitle><h2>{{ t('ops.nodes.edit.addresses') }}</h2></CardTitle>
          <CardDescription>{{ t('ops.nodes.edit.addressesHint') }}</CardDescription>
        </CardHeader>
        <CardContent class="grid gap-4">
          <fieldset class="flex flex-col gap-1.5">
            <legend class="mb-1.5 text-sm font-medium">{{ t('ops.nodes.edit.domains') }}</legend>
            <ol v-if="form.domains.length" class="divide-y rounded-lg border">
              <li v-for="(d, i) in form.domains" :key="d" class="flex items-center gap-2 px-3 py-1.5">
                <span class="w-5 text-xs text-muted-foreground tabular">{{ i + 1 }}</span>
                <span class="min-w-0 flex-1 truncate font-mono text-sm">{{ d }}</span>
                <Button type="button" variant="ghost" size="icon" class="size-10 md:size-7" :disabled="i === 0" :aria-label="t('ops.nodes.edit.moveUp', { name: d })" @click="move(i, -1)"><ArrowUp /></Button>
                <Button type="button" variant="ghost" size="icon" class="size-10 md:size-7" :disabled="i === form.domains.length - 1" :aria-label="t('ops.nodes.edit.moveDown', { name: d })" @click="move(i, 1)"><ArrowDown /></Button>
                <Button type="button" variant="ghost" size="icon" class="size-10 md:size-7" :aria-label="t('ops.nodes.edit.removeDomain', { name: d })" @click="form.domains.splice(i, 1)"><X /></Button>
              </li>
            </ol>
            <p v-else :class="hint">{{ t('ops.nodes.edit.noDomains') }}</p>
            <div class="flex gap-2">
              <input
                v-model="newDomain"
                inputmode="url"
                autocapitalize="off"
                spellcheck="false"
                placeholder="edge1.example.com"
                :aria-label="t('ops.nodes.edit.addDomain')"
                :aria-invalid="!!err('domains')"
                :class="input"
                @keydown.enter.prevent="addDomain"
              />
              <Button type="button" variant="outline" class="h-11 md:h-9" :disabled="!newDomain.trim()" @click="addDomain"><Plus /> {{ t('ops.nodes.edit.add') }}</Button>
            </div>
            <p v-if="err('domains')" :class="bad">{{ err('domains') }}</p>
            <p :class="hint">{{ t('ops.nodes.edit.domainsHint') }}</p>
          </fieldset>
          <label class="flex items-start justify-between gap-4">
            <span>
              <span class="block text-sm font-medium">{{ t('ops.nodes.edit.randomDomain') }}</span>
              <span :class="['block', hint]">{{ t('ops.nodes.edit.randomDomainHint') }}</span>
            </span>
            <Switch v-model="form.random_domain" />
          </label>
          <label class="flex items-start justify-between gap-4">
            <span>
              <span class="block text-sm font-medium">{{ t('ops.nodes.edit.proxied') }}</span>
              <span :class="['block', hint]">{{ t('ops.nodes.edit.proxiedHint') }}</span>
            </span>
            <Switch v-model="form.domain_proxied" />
          </label>
          <p v-if="form.domain_proxied" role="note" class="flex gap-2 rounded-lg border border-warning/40 bg-warning/8 px-3 py-2 text-sm text-warning-foreground dark:text-warning">
            <TriangleAlert class="mt-0.5 size-4 shrink-0" aria-hidden="true" /> {{ t('ops.nodes.edit.proxiedWarn') }}
          </p>
          <div class="grid gap-4 sm:grid-cols-2">
            <div class="flex flex-col gap-1.5">
              <label for="ne-v4" class="text-sm font-medium">{{ t('ops.nodes.edit.ipv4') }}</label>
              <input id="ne-v4" v-model="form.public_ipv4" inputmode="decimal" spellcheck="false" placeholder="203.0.113.10" :aria-invalid="!!err('public_ipv4')" :class="input" />
              <p v-if="err('public_ipv4')" :class="bad">{{ err('public_ipv4') }}</p>
            </div>
            <div class="flex flex-col gap-1.5">
              <label for="ne-v6" class="text-sm font-medium">{{ t('ops.nodes.edit.ipv6') }}</label>
              <input id="ne-v6" v-model="form.public_ipv6" spellcheck="false" placeholder="2001:db8::10" :aria-invalid="!!err('public_ipv6')" :class="input" />
              <p v-if="err('public_ipv6')" :class="bad">{{ err('public_ipv6') }}</p>
            </div>
          </div>
          <p :class="['-mt-2', hint]">{{ t('ops.nodes.edit.ipHint') }}</p>
          <div class="flex flex-col gap-1.5">
            <label for="ne-internal" class="text-sm font-medium">{{ t('ops.nodes.settings.internalUrl') }}</label>
            <input id="ne-internal" v-model="form.internal_url" inputmode="url" spellcheck="false" placeholder="https://10.0.0.11:8091" :aria-invalid="!!err('internal_url')" :class="input" />
            <p :class="err('internal_url') ? bad : hint">{{ err('internal_url') || t('ops.nodes.settings.internalUrlHint') }}</p>
          </div>
        </CardContent>
      </Card>

      <!-- Ports -->
      <Card>
        <CardHeader>
          <CardTitle><h2>{{ t('ops.nodes.edit.ports') }}</h2></CardTitle>
          <CardDescription>{{ t('ops.nodes.edit.portsHint') }}</CardDescription>
        </CardHeader>
        <CardContent class="grid gap-4 sm:grid-cols-2">
          <div class="flex flex-col gap-1.5">
            <label for="ne-http" class="text-sm font-medium">{{ t('ops.nodes.settings.httpPort') }}</label>
            <input id="ne-http" v-model.number="form.http_port" type="number" min="1" max="65535" inputmode="numeric" :aria-invalid="!!err('http_port')" :class="input" />
            <p v-if="err('http_port')" :class="bad">{{ err('http_port') }}</p>
          </div>
          <div class="flex flex-col gap-1.5">
            <label for="ne-https" class="text-sm font-medium">{{ t('ops.nodes.settings.httpsPort') }}</label>
            <input id="ne-https" v-model.number="form.https_port" type="number" min="1" max="65535" inputmode="numeric" :aria-invalid="!!err('https_port')" :class="input" />
            <p v-if="err('https_port')" :class="bad">{{ err('https_port') }}</p>
          </div>
          <div class="flex flex-col gap-1.5">
            <label for="ne-xhttp" class="text-sm font-medium">{{ t('ops.nodes.edit.extraHttp') }}</label>
            <input id="ne-xhttp" v-model="form.extra_http_ports" inputmode="numeric" placeholder="80, 8080" :aria-invalid="!!err('extra_http_ports')" :class="input" />
            <p v-if="err('extra_http_ports')" :class="bad">{{ err('extra_http_ports') }}</p>
          </div>
          <div class="flex flex-col gap-1.5">
            <label for="ne-xhttps" class="text-sm font-medium">{{ t('ops.nodes.edit.extraHttps') }}</label>
            <input id="ne-xhttps" v-model="form.extra_https_ports" inputmode="numeric" placeholder="443" :aria-invalid="!!err('extra_https_ports')" :class="input" />
            <p v-if="err('extra_https_ports')" :class="bad">{{ err('extra_https_ports') }}</p>
          </div>
          <p :class="['sm:col-span-2', hint]">
            {{ t('ops.nodes.edit.extraHint') }}
            <code v-if="extraPorts" class="rounded bg-muted px-1 font-mono">sudo ufw allow {{ extraPorts }}/tcp</code>
          </p>
          <label class="flex items-start justify-between gap-4 sm:col-span-2">
            <span>
              <span class="block text-sm font-medium">{{ t('ops.nodes.edit.httpsOnly') }}</span>
              <span :class="['block', hint]">{{ t('ops.nodes.edit.httpsOnlyHint') }}</span>
            </span>
            <Switch v-model="form.https_only" />
          </label>
        </CardContent>
      </Card>

      <!-- Capacity and network -->
      <Card>
        <CardHeader>
          <CardTitle><h2>{{ t('ops.nodes.edit.capacity') }}</h2></CardTitle>
          <CardDescription>{{ t('ops.nodes.edit.capacityHint') }}</CardDescription>
        </CardHeader>
        <CardContent class="grid gap-4 sm:grid-cols-2">
          <div class="flex flex-col gap-1.5">
            <label for="ne-max" class="text-sm font-medium">{{ t('ops.nodes.settings.maxClients') }}</label>
            <input id="ne-max" v-model.number="form.max_clients" type="number" min="0" inputmode="numeric" :aria-invalid="!!err('max_clients')" :class="input" />
            <p :class="err('max_clients') ? bad : hint">{{ err('max_clients') || t('ops.nodes.settings.maxClientsHint') }}</p>
          </div>
          <div class="flex flex-col gap-1.5">
            <label for="ne-weight" class="text-sm font-medium">{{ t('ops.nodes.settings.weight') }}</label>
            <input id="ne-weight" v-model.number="form.weight" type="number" min="0" max="1000" inputmode="numeric" :aria-invalid="!!err('weight')" :class="input" />
            <p :class="err('weight') ? bad : hint">{{ err('weight') || t('ops.nodes.settings.weightHint') }}</p>
          </div>
          <div class="flex flex-col gap-1.5">
            <label for="ne-bw" class="text-sm font-medium">{{ t('ops.nodes.edit.guaranteed') }}</label>
            <input id="ne-bw" v-model.number="form.guaranteed_mbps" type="number" min="0" inputmode="numeric" :aria-invalid="!!err('guaranteed_mbps')" :class="input" />
            <p :class="err('guaranteed_mbps') ? bad : hint">{{ err('guaranteed_mbps') || t('ops.nodes.edit.guaranteedHint') }}</p>
          </div>
          <div class="flex flex-col gap-1.5">
            <label for="ne-iface" class="text-sm font-medium">{{ t('ops.nodes.edit.iface') }}</label>
            <Select v-model="form.network_interface">
              <SelectTrigger id="ne-iface" class="h-11 w-full md:h-9"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="auto">{{ t('ops.nodes.edit.ifaceAuto') }}</SelectItem>
                <SelectItem v-for="i in ifaces" :key="i.name" :value="i.name">{{ i.speed ? `${i.name} (${i.speed >= 1000 ? `${i.speed / 1000} Gbit/s` : `${i.speed} Mbit/s`})` : i.name }}</SelectItem>
                <SelectItem v-if="form.network_interface !== 'auto' && !ifaces.some((i) => i.name === form.network_interface)" :value="form.network_interface">{{ form.network_interface }}</SelectItem>
              </SelectContent>
            </Select>
            <p :class="err('network_interface') ? bad : hint">{{ err('network_interface') || t('ops.nodes.edit.ifaceHint') }}</p>
          </div>
        </CardContent>
      </Card>

      <!-- Routing rules -->
      <Card>
        <CardHeader>
          <CardTitle><h2>{{ t('ops.nodes.edit.routing') }}</h2></CardTitle>
          <CardDescription>{{ t('ops.nodes.edit.routingHint') }}</CardDescription>
        </CardHeader>
        <CardContent class="grid gap-5">
          <div v-for="r in (['geo', 'isp'] as const)" :key="r" class="grid gap-4 sm:grid-cols-[1fr_14rem]">
            <div class="flex flex-col gap-1.5">
              <label :for="`ne-${r}`" class="text-sm font-medium">{{ t(`ops.nodes.edit.${r}`) }}</label>
              <input v-if="r === 'geo'" id="ne-geo" v-model="form.geo_countries" autocapitalize="characters" spellcheck="false" placeholder="BR, PT" :aria-invalid="!!err('geo_countries')" :class="input" />
              <textarea v-else id="ne-isp" v-model="form.isp_names" spellcheck="false" placeholder="Claro&#10;AS28573" :aria-invalid="!!err('isp_names')" :class="area" />
              <p :class="err(`${r === 'geo' ? 'geo_countries' : 'isp_names'}`) ? bad : hint">
                {{ err(r === 'geo' ? 'geo_countries' : 'isp_names') || t(`ops.nodes.edit.${r}Hint`) }}
              </p>
            </div>
            <div class="flex flex-col gap-1.5">
              <label :for="`ne-${r}-mode`" class="text-sm font-medium">{{ t('ops.nodes.edit.mode') }}</label>
              <Select v-model="form[`${r}_mode`]">
                <SelectTrigger :id="`ne-${r}-mode`" class="h-11 w-full md:h-9"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem v-for="m in (['preferred', 'fallback', 'strict'] as const)" :key="m" :value="m">{{ t(`ops.nodes.edit.modes.${m}`) }}</SelectItem>
                </SelectContent>
              </Select>
              <p :class="hint">{{ t(`ops.nodes.edit.modes.${form[`${r}_mode`]}Hint`) }}</p>
            </div>
          </div>
        </CardContent>
      </Card>

      <!-- Delivery -->
      <Card>
        <CardHeader>
          <CardTitle><h2>{{ t('ops.nodes.edit.delivery') }}</h2></CardTitle>
          <CardDescription>{{ t('ops.nodes.edit.deliveryHint') }}</CardDescription>
        </CardHeader>
        <CardContent class="grid gap-4 sm:grid-cols-2">
          <div class="flex flex-col gap-1.5">
            <label for="ne-delivery" class="text-sm font-medium">{{ t('ops.nodes.settings.delivery') }}</label>
            <Select v-model="form.delivery_mode">
              <SelectTrigger id="ne-delivery" class="h-11 w-full md:h-9"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="redirect">{{ t('ops.nodes.settings.redirect') }}</SelectItem>
                <SelectItem value="proxy">{{ t('ops.nodes.settings.proxy') }}</SelectItem>
              </SelectContent>
            </Select>
            <p :class="hint">{{ t(`ops.nodes.settings.${form.delivery_mode}Hint`) }}</p>
          </div>
          <div class="flex flex-col gap-1.5">
            <label for="ne-ffmpeg" class="text-sm font-medium">{{ t('ops.nodes.settings.ffmpeg') }}</label>
            <Select v-model="form.ffmpeg_version">
              <SelectTrigger id="ne-ffmpeg" class="h-11 w-full md:h-9"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="newest">{{ t('ops.nodes.settings.newest') }}</SelectItem>
                <SelectItem v-for="v in n.ffmpeg_versions" :key="v" :value="v">FFmpeg {{ v }}</SelectItem>
              </SelectContent>
            </Select>
            <p :class="err('ffmpeg_version') ? bad : hint">{{ err('ffmpeg_version') || t('ops.nodes.edit.ffmpegHint') }}</p>
          </div>
        </CardContent>
      </Card>

      <!-- Security and storage -->
      <Card>
        <CardHeader>
          <CardTitle><h2>{{ t('ops.nodes.edit.security') }}</h2></CardTitle>
          <CardDescription>{{ t('ops.nodes.edit.securityHint') }}</CardDescription>
        </CardHeader>
        <CardContent class="grid gap-4">
          <div class="flex flex-col gap-1.5">
            <label for="ne-wl" class="text-sm font-medium">{{ t('ops.nodes.edit.whitelist') }}</label>
            <textarea id="ne-wl" v-model="form.whitelist" spellcheck="false" placeholder="10.0.0.0/8&#10;192.0.2.5" :aria-invalid="!!err('whitelist')" :class="area" />
            <p :class="err('whitelist') ? bad : hint">{{ err('whitelist') || t('ops.nodes.edit.whitelistHint') }}</p>
          </div>
          <label class="flex items-start justify-between gap-4">
            <span>
              <span class="block text-sm font-medium">{{ t('ops.nodes.settings.storage') }}</span>
              <span :class="['block', hint]">{{ t('ops.nodes.settings.storageHint') }}</span>
            </span>
            <Switch v-model="form.is_storage" />
          </label>
          <div class="flex flex-col gap-1.5">
            <label for="ne-media" class="text-sm font-medium">{{ t('ops.nodes.edit.mediaRoots') }}</label>
            <textarea id="ne-media" v-model="form.media_roots" spellcheck="false" placeholder="/srv/media" :aria-invalid="!!err('media_roots')" :class="area" />
            <p :class="err('media_roots') ? bad : hint">{{ err('media_roots') || t('ops.nodes.edit.mediaRootsHint') }}</p>
          </div>
          <div class="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div class="flex flex-col gap-1.5">
              <label for="ne-archive" class="text-sm font-medium">{{ t('ops.nodes.edit.archivePath') }}</label>
              <input id="ne-archive" v-model="form.archive_path" spellcheck="false" placeholder="/var/lib/bitstream/archive" :aria-invalid="!!err('archive_path')" :class="input" />
              <p :class="err('archive_path') ? bad : hint">{{ err('archive_path') || t('ops.nodes.edit.archivePathHint') }}</p>
            </div>
            <div class="flex flex-col gap-1.5">
              <label for="ne-archive-quota" class="text-sm font-medium">{{ t('ops.nodes.edit.archiveQuota') }}</label>
              <input id="ne-archive-quota" v-model.number="form.archive_quota_gb" type="number" min="0" inputmode="numeric" :aria-invalid="!!err('archive_quota_gb')" :class="input" />
              <p :class="err('archive_quota_gb') ? bad : hint">{{ err('archive_quota_gb') || t('ops.nodes.edit.archiveQuotaHint') }}</p>
            </div>
          </div>
          <label class="flex items-start justify-between gap-4">
            <span>
              <span class="block text-sm font-medium">{{ t('ops.nodes.settings.internalSources') }}</span>
              <span :class="['block', hint]">{{ t('ops.nodes.settings.internalSourcesHint') }}</span>
            </span>
            <Switch v-model="form.allow_internal_sources" />
          </label>
        </CardContent>
      </Card>

      <div class="sticky bottom-0 -mx-4 flex justify-end gap-2 border-t bg-background/95 px-4 py-3 backdrop-blur sm:mx-0 sm:rounded-xl sm:border">
        <Button variant="outline" size="lg" as-child><RouterLink :to="`/nodes/${id}`">{{ t('common.cancel') }}</RouterLink></Button>
        <Button size="lg" type="submit" :disabled="save.isPending.value">{{ t('ops.common.saveChanges') }}</Button>
      </div>
    </form>
  </template>
</template>
