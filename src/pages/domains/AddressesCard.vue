<script setup lang="ts">
import { ChevronRight, CircleCheck, Copy, ExternalLink, Globe, LayoutDashboard, LoaderCircle, MonitorPlay, RefreshCw, Smartphone, TriangleAlert } from '@lucide/vue'
import { useMutation, useQuery, useQueryClient } from '@tanstack/vue-query'
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { toast } from 'vue-sonner'
import { domainsApi } from '@/api/domains'
import { errorMessage } from '@/api/errors'
import { opsNodesApi, settingsApi } from '@/api/ops'
import type { DomainIssue } from '@/api/types'
import CopyField from '@/components/common/CopyField.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import QueryError from '@/components/common/QueryError.vue'
import SkeletonForm from '@/components/common/skeletons/SkeletonForm.vue'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { confirm } from '@/composables/useConfirm'
import { useFormat } from '@/composables/useFormat'
import { copyText } from '@/lib/ops'
import AddressDialog from './AddressDialog.vue'
import AddressStatus from './AddressStatus.vue'
import { isProblem, statusOf } from './status'
import { checkDns } from './useAddressSave'
import VideoAddressesDialog from './VideoAddressesDialog.vue'

/** What each address of this install is for, if it works, and one button to change it. */
const emit = defineEmits<{ go: [tab: 'cloudflare' | 'certificates'] }>()
const { t } = useI18n()
const fmt = useFormat()
const qc = useQueryClient()

const view = useQuery({ queryKey: ['domains'], queryFn: domainsApi.get, meta: { silent: true } })
const cf = useQuery({ queryKey: ['cloudflare'], queryFn: settingsApi.cloudflare, meta: { silent: true } })
const connected = computed(() => cf.data.value?.token_set ?? false)
const cfZones = useQuery({ queryKey: ['cloudflare-zones'], queryFn: settingsApi.cloudflareZones, enabled: connected, meta: { silent: true } })
const certs = useQuery({ queryKey: ['certificates'], queryFn: settingsApi.certificates, meta: { silent: true } })
const links = useQuery({ queryKey: ['domain-links'], queryFn: domainsApi.links, meta: { silent: true } })
const nodes = useQuery({ queryKey: ['nodes', 'all'], queryFn: () => opsNodesApi.list({ per_page: 200 }).then((r) => r.data), meta: { silent: true } })
const verify = useQuery({ queryKey: ['domains-verify'], queryFn: domainsApi.verify, staleTime: 60_000, meta: { silent: true } })

const plan = computed(() => view.data.value?.plan)
// Domains the panel uses first, in their order, then the rest of the accounts.
const zones = computed(() => [...new Set([...(cf.data.value?.domains ?? []).map((d) => d.name ?? ''), ...(cfZones.data.value ?? []).map((z) => z.name ?? '')])].filter(Boolean))
const checkOf = (h: string) => verify.data.value?.find((c) => c.host === h)
const certOf = (h: string) => certs.data.value?.find((c) => c.domain === h)
const stateOf = (h: string) => statusOf(checkOf(h), certOf(h), verify.isFetching.value)
const warnings = (nodeId: number | undefined, ...codes: DomainIssue['code'][]) =>
  (view.data.value?.warnings ?? []).filter((w) => codes.includes(w.code) && w.node_id === nodeId)

const uses = computed(() =>
  (['panel', 'apps'] as const).map((kind) => {
    const host = (kind === 'panel' ? plan.value?.admin_panel : plan.value?.client_api) ?? ''
    const kept = (kind === 'panel' ? plan.value?.kept_panel : plan.value?.kept_client) ?? []
    const link = links.data.value?.find((l) => l.key === (kind === 'panel' ? 'admin_panel' : 'client_api'))?.url
    return {
      kind,
      host,
      kept,
      also: (kind === 'panel' ? view.data.value?.also_panel : view.data.value?.also_client) ?? [],
      url: link ?? (host ? `https://${host}` : ''),
      icon: kind === 'panel' ? LayoutDashboard : Smartphone,
      issues: warnings(undefined, ...(kind === 'panel' ? (['admin_client_same_domain', 'panel_origin_not_allowed'] as const) : (['panel_url_exposes_control'] as const))),
    }
  }),
)
// Servers with something to fix come first.
const servers = computed(() =>
  (view.data.value?.nodes ?? [])
    .map((n) => {
      const bad = n.hosts.filter((h) => isProblem(stateOf(h))).length
      const issues = warnings(n.id, 'streaming_on_admin_domain')
      return { ...n, bad, issues, checking: n.hosts.some((h) => stateOf(h) === 'checking') }
    })
    .sort((a, b) => Number(b.bad + b.issues.length > 0) - Number(a.bad + a.issues.length > 0)),
)
const fresh = computed(() => !plan.value?.admin_panel && !plan.value?.client_api && !servers.value.some((n) => n.hosts.length))
const here = window.location.host

const copied = ref('')
let timer: ReturnType<typeof setTimeout> | undefined
async function copy(text: string) {
  await copyText(text)
  copied.value = text
  clearTimeout(timer)
  timer = setTimeout(() => (copied.value = ''), 2000)
}
const withHost = (url: string, from: string, to: string) => url.replace(`//${from}`, `//${to}`)

// Windows. `hide` opens one with "Hide the IP" already on.
const edit = ref<{ kind: 'panel' | 'apps'; hide: boolean } | null>(null)
const editOpen = computed({ get: () => edit.value !== null, set: (v) => !v && (edit.value = null) })
const video = ref<{ id: number; hide: boolean } | null>(null)
const videoOpen = computed({ get: () => video.value !== null, set: (v) => !v && (video.value = null) })
const videoNode = computed(() => nodes.data.value?.find((n) => n.id === video.value?.id))
/** The server keeps an old address when it was really in use: it has a certificate, or this page is open on it. */
const keepsOld = (h: string) => window.location.hostname === h || ['valid', 'expiring'].includes(certOf(h)?.status ?? '')

const fix = useMutation({
  mutationFn: async () => {
    const skipped = (await domainsApi.dns()).find((c) => c.result === 'skipped' && c.reason !== 'external_panel')
    qc.setQueryData(['domains-verify'], await checkDns())
    return skipped
  },
  onSuccess: (s) => {
    if (s) toast.error(`${s.host}: ${t(`domainsPlan.dns.reasons.${s.reason ?? 'outside_zone'}`)}`)
    else toast.success(t('domainsPlan.dns.updated'))
  },
  onError: (e) => toast.error(errorMessage(e)),
})
const forget = useMutation({
  mutationFn: (x: { kind: 'panel' | 'apps'; host: string }) => {
    const p = plan.value!
    const without = (l?: string[]) => (l ?? []).filter((h) => h !== x.host)
    return domainsApi.save({ ...p, ...(x.kind === 'panel' ? { kept_panel: without(p.kept_panel) } : { kept_client: without(p.kept_client) }) })
  },
  onSuccess: (v) => {
    qc.setQueryData(['domains'], v)
    void verify.refetch()
  },
  onError: (e) => toast.error(errorMessage(e)),
})
async function askForget(kind: 'panel' | 'apps', host: string) {
  const ok = await confirm({
    title: t('domainsPlan.reserve.removeTitle', { host }),
    description: t('domainsPlan.reserve.removeBody'),
    confirmText: t('domainsPlan.reserve.remove'),
    destructive: true,
  })
  if (ok) forget.mutate({ kind, host })
}
function recheck() {
  void view.refetch()
  void certs.refetch()
  void verify.refetch()
}
const row = 'grid grid-cols-[2.5rem_minmax(0,1fr)] gap-x-3 px-4 py-5 sm:px-5'
const issueBox = 'flex flex-col items-start gap-2 rounded-lg border border-warning/30 bg-warning/10 px-3 py-2.5 text-sm'
</script>

<template>
  <QueryError v-if="view.error.value" :error="view.error.value" @retry="view.refetch()" />
  <SkeletonForm v-else-if="view.isPending.value || cf.isPending.value" :fields="3" />
  <EmptyState v-else-if="fresh" :icon="Globe" :title="t('domainsPlan.fresh.title')" :description="t('domainsPlan.fresh.body', { host: here })">
    <Button v-if="!connected" class="h-11 md:h-9" @click="emit('go', 'cloudflare')">{{ t('domainsPlan.fresh.connect') }}</Button>
    <Button :variant="connected ? 'default' : 'outline'" class="h-11 md:h-9" @click="edit = { kind: 'panel', hide: true }">{{ t(connected ? 'domainsPlan.fresh.choose' : 'domainsPlan.fresh.byHand') }}</Button>
  </EmptyState>
  <Card v-else class="py-0">
    <CardContent class="divide-y p-0">
      <!-- Panel and apps -->
      <section v-for="u in uses" :key="u.kind" :class="row" :aria-labelledby="`use-${u.kind}`">
        <span class="grid size-10 place-items-center rounded-lg bg-accent text-accent-foreground"><component :is="u.icon" class="size-5" aria-hidden="true" /></span>
        <div class="flex min-w-0 flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div class="flex min-w-0 flex-1 flex-col gap-2">
            <div>
              <h3 :id="`use-${u.kind}`" class="text-sm font-bold">{{ t(`domainsPlan.names.${u.kind}`) }}</h3>
              <p class="text-[13px] text-muted-foreground">{{ t(`domainsPlan.uses.${u.kind}`) }}</p>
            </div>
            <p v-if="u.host" class="font-mono text-base font-medium [overflow-wrap:anywhere] md:text-lg">{{ u.host }}</p>
            <p v-else class="text-sm text-muted-foreground">{{ t('domainsPlan.noAddress') }}</p>
            <AddressStatus
              v-if="u.host"
              :check="checkOf(u.host)"
              :cert="certOf(u.host)"
              :checking="verify.isFetching.value"
              :connected="connected"
              :busy="fix.isPending.value"
              @dns="fix.mutate()"
              @hide="edit = { kind: u.kind, hide: true }"
              @cert="emit('go', 'certificates')"
            />
            <div v-for="w in u.issues" :key="w.code" role="status" :class="issueBox">
              <p class="flex items-start gap-2"><TriangleAlert class="mt-0.5 size-4 shrink-0 text-warning-foreground dark:text-warning" aria-hidden="true" /> {{ t(`domainsPlan.issues.${w.code}`, { hosts: w.hosts.join(', ') }) }}</p>
              <CopyField v-if="w.code === 'panel_origin_not_allowed'" class="w-full" :label="t('domainsPlan.fix.support')" :value="`http.spa_origins: ${w.hosts.join(', ')}`" mono />
              <Button v-else-if="w.code === 'admin_client_same_domain'" size="sm" variant="outline" class="h-9 md:h-7" @click="emit('go', 'cloudflare')">{{ t('domainsPlan.fix.reserve') }}</Button>
            </div>
            <details v-if="u.also.length" class="group text-[13px]">
              <summary class="flex min-h-9 cursor-pointer list-none items-center gap-1 text-muted-foreground md:min-h-0">
                <ChevronRight class="size-3.5 shrink-0 transition-transform group-open:rotate-90" aria-hidden="true" />
                {{ t(`domainsPlan.reserve.${u.kind}`, { count: u.also.length }, u.also.length) }}
              </summary>
              <ul class="mt-1.5 divide-y rounded-lg border">
                <li v-for="h in u.also" :key="h" class="flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2">
                  <div class="min-w-0 flex-1 basis-48">
                    <p class="font-mono text-sm [overflow-wrap:anywhere]">{{ h }}</p>
                    <p v-if="u.kept.includes(h)" class="text-muted-foreground">{{ t('domainsPlan.reserve.old') }}</p>
                    <AddressStatus v-if="isProblem(stateOf(h))" :check="checkOf(h)" :cert="certOf(h)" :checking="false" :connected="connected" :busy="fix.isPending.value" @dns="fix.mutate()" @cert="emit('go', 'certificates')" />
                  </div>
                  <Button variant="ghost" size="sm" class="h-10 md:h-7" @click="copy(withHost(u.url, u.host, h))">{{ t(copied === withHost(u.url, u.host, h) ? 'common.copied' : 'common.copy') }}</Button>
                  <Button v-if="u.kept.includes(h)" variant="ghost" size="sm" class="h-10 text-destructive md:h-7" @click="askForget(u.kind, h)">{{ t('domainsPlan.reserve.remove') }}</Button>
                </li>
              </ul>
            </details>
          </div>
          <div :class="['grid shrink-0 gap-2 sm:flex', u.host && 'grid-cols-2']">
            <Button v-if="u.host && u.kind === 'panel'" as="a" :href="`${u.url.replace(/\/$/, '')}/welcome`" target="_blank" rel="noopener" variant="outline" class="h-11 md:h-9"><ExternalLink aria-hidden="true" /> {{ t('domainsPlan.links.open') }}</Button>
            <Button v-else-if="u.host" variant="outline" class="h-11 md:h-9" @click="copy(u.url)"><CircleCheck v-if="copied === u.url" class="text-success" aria-hidden="true" /><Copy v-else aria-hidden="true" /> {{ t(copied === u.url ? 'common.copied' : 'common.copy') }}</Button>
            <Button variant="outline" class="h-11 md:h-9" :aria-label="`${t('domainsPlan.edit')}: ${t(`domainsPlan.names.${u.kind}`)}`" @click="edit = { kind: u.kind, hide: false }">{{ t(u.host ? 'domainsPlan.edit' : 'domainsPlan.pickOne') }}</Button>
          </div>
        </div>
      </section>

      <!-- Video, one row per server -->
      <section id="video" :class="row" aria-labelledby="use-video">
        <span class="grid size-10 place-items-center rounded-lg bg-accent text-accent-foreground"><MonitorPlay class="size-5" aria-hidden="true" /></span>
        <div class="min-w-0">
          <h3 id="use-video" class="text-sm font-bold">{{ t('domainsPlan.names.video') }}</h3>
          <p class="text-[13px] text-muted-foreground">{{ t('domainsPlan.uses.video') }}</p>
          <p v-if="!servers.length" class="mt-2 text-sm text-muted-foreground">{{ t('domainsPlan.servers.none') }}</p>
        </div>
        <ul v-if="servers.length" class="col-span-2 mt-3 divide-y rounded-lg border sm:col-span-1 sm:col-start-2">
          <li v-for="n in servers" :key="n.id" class="flex flex-col gap-3 p-3 sm:flex-row sm:items-start">
            <div class="flex min-w-0 flex-1 flex-col gap-1.5">
              <p class="font-medium [overflow-wrap:anywhere]">{{ n.name }}</p>
              <p v-if="!n.hosts.length" class="text-[13px] text-muted-foreground">{{ t('domainsPlan.video.none') }}</p>
              <details v-else class="group text-[13px]" :open="n.bad > 0">
                <summary class="flex min-h-9 cursor-pointer list-none items-center gap-1.5 md:min-h-0">
                  <LoaderCircle v-if="n.checking" class="size-3.5 shrink-0 animate-spin text-muted-foreground" aria-hidden="true" />
                  <TriangleAlert v-else-if="n.bad" class="size-3.5 shrink-0 text-warning-foreground dark:text-warning" aria-hidden="true" />
                  <CircleCheck v-else class="size-3.5 shrink-0 text-success" aria-hidden="true" />
                  <span :class="n.bad ? 'text-foreground' : 'text-muted-foreground'">
                    {{ n.bad ? t('domainsPlan.video.bad', { bad: n.bad, count: n.hosts.length }, n.bad) : t('domainsPlan.video.ready', { count: n.hosts.length }, n.hosts.length) }}
                    · {{ t(n.proxied ? 'domainsPlan.hide.on' : 'domainsPlan.hide.off') }}
                  </span>
                  <ChevronRight class="size-3.5 shrink-0 text-muted-foreground transition-transform group-open:rotate-90" aria-hidden="true" />
                </summary>
                <ul class="mt-2 space-y-2">
                  <li v-for="(h, i) in n.hosts" :key="h">
                    <p class="flex flex-wrap gap-x-2">
                      <span class="font-mono text-sm [overflow-wrap:anywhere]">{{ h }}</span>
                      <span class="self-center text-xs text-muted-foreground">{{ t(i === 0 ? 'domainsPlan.servers.main' : 'domainsPlan.servers.backup') }}</span>
                    </p>
                    <AddressStatus v-if="isProblem(stateOf(h))" :check="checkOf(h)" :cert="certOf(h)" :checking="false" :connected="connected" :busy="fix.isPending.value" @dns="fix.mutate()" @cert="emit('go', 'certificates')" />
                  </li>
                </ul>
              </details>
              <Button v-if="n.hosts.length && !n.proxied && connected" size="sm" variant="outline" class="h-9 self-start md:h-7" @click="video = { id: n.id, hide: true }">{{ t('domainsPlan.fix.hide') }}</Button>
              <div v-for="w in n.issues" :key="w.code" role="status" :class="issueBox">
                <p class="flex items-start gap-2"><TriangleAlert class="mt-0.5 size-4 shrink-0 text-warning-foreground dark:text-warning" aria-hidden="true" /> {{ t(`domainsPlan.issues.${w.code}`, { hosts: w.hosts.join(', ') }) }}</p>
              </div>
            </div>
            <Button variant="outline" class="h-11 md:h-9" :disabled="!nodes.data.value" :aria-label="`${t('domainsPlan.edit')}: ${n.name}`" @click="video = { id: n.id, hide: false }">{{ t(n.hosts.length ? 'domainsPlan.edit' : 'domainsPlan.pickOne') }}</Button>
          </li>
        </ul>
      </section>

      <div class="flex flex-wrap items-center justify-between gap-2 px-4 py-3 sm:px-5">
        <p class="text-[13px] text-muted-foreground" aria-live="polite">
          <template v-if="verify.isFetching.value">{{ t('domainsPlan.status.checking') }}</template>
          <span v-else-if="verify.error.value" class="text-destructive">{{ errorMessage(verify.error.value) }}</span>
          <template v-else-if="verify.dataUpdatedAt.value">{{ t('domainsPlan.checkedAt', { when: fmt.relative(verify.dataUpdatedAt.value) }) }}</template>
        </p>
        <Button variant="ghost" class="h-11 md:h-9" :disabled="verify.isFetching.value || fix.isPending.value" @click="recheck"><RefreshCw :class="verify.isFetching.value && 'animate-spin'" aria-hidden="true" /> {{ t('domainsPlan.checkNow') }}</Button>
      </div>
    </CardContent>
  </Card>

  <AddressDialog v-if="edit && plan" v-model:open="editOpen" :kind="edit.kind" :plan="plan" :zones="zones" :connected="connected" :hide="edit.hide" :keeps-old="keepsOld(edit.kind === 'panel' ? plan.admin_panel : plan.client_api)" />
  <VideoAddressesDialog v-if="video && videoNode" v-model:open="videoOpen" :node="videoNode" :zones="zones" :connected="connected" :hide="video.hide" />
</template>
