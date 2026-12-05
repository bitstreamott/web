<script setup lang="ts">
import { CircleCheck, LoaderCircle, Plus, RefreshCw, Repeat, ShieldAlert, ShieldCheck, Trash2, TriangleAlert, Waypoints } from '@lucide/vue'
import { useMutation, useQuery, useQueryClient } from '@tanstack/vue-query'
import { computed, reactive, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { toast } from 'vue-sonner'
import { edgesApi } from '@/api/edges'
import type { PanelEdge, PanelEdgeCreated, PanelEdgeSettings, PanelEdgeView } from '@/api/types'
import EmptyState from '@/components/common/EmptyState.vue'
import PageHeader from '@/components/common/PageHeader.vue'
import QueryError from '@/components/common/QueryError.vue'
import ResponsiveDialog from '@/components/common/ResponsiveDialog.vue'
import StatusBadge, { type Status } from '@/components/common/StatusBadge.vue'
import SkeletonList from '@/components/common/skeletons/SkeletonList.vue'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from '@/components/ui/card'
import { Switch } from '@/components/ui/switch'
import { confirm } from '@/composables/useConfirm'
import { useFormat } from '@/composables/useFormat'
import { useAuthStore } from '@/stores/auth'
import SshInstallPanel from '@/pages/nodes/SshInstallPanel.vue'

/**
 * Panel proxies (bs-edge): cheap servers between Cloudflare and the control, so the
 * control IP is never published. Add, replace (burn) and remove them, see their health,
 * and turn on the lockdown that makes the control answer only through them.
 */
const { t, te } = useI18n()
// DNS warnings are codes ("control_ip <name> <type>"); older rows were English text.
const warnText = (w: string) => {
  const [code, name, type] = w.split(' ')
  return te(`edges.dns.warn.${code}`) ? t(`edges.dns.warn.${code}`, { name, type }) : w
}
const fmt = useFormat()
const auth = useAuthStore()
const qc = useQueryClient()
const canWrite = computed(() => auth.can('nodes:write'))
const canSettings = computed(() => auth.can('settings:write'))

const view = useQuery({ queryKey: ['panel-edges'], queryFn: edgesApi.list, refetchInterval: 5_000, meta: { silent: true } })
const edges = computed(() => view.data.value?.data ?? [])
const setView = (v: PanelEdgeView) => qc.setQueryData(['panel-edges'], v)

const statusOf = (e: PanelEdge): Status => ({ online: 'online', offline: 'offline', pending: 'starting', burned: 'disabled' })[e.status] as Status

// ---- add / replace ----
const adding = ref(false)
const replacing = ref<PanelEdge | null>(null)
const form = reactive({ name: '', ip: '' })
const created = ref<PanelEdgeCreated | null>(null)
watch(adding, (v) => {
  if (!v) {
    created.value = null
    replacing.value = null
  }
})
function openAdd(e?: PanelEdge) {
  replacing.value = e ?? null
  form.name = e ? '' : t('edges.add.defaultName', { n: edges.value.length + 1 })
  form.ip = ''
  created.value = null
  adding.value = true
}
const create = useMutation({
  mutationFn: () => {
    const body = { name: form.name.trim(), ip: form.ip.trim() || undefined }
    return replacing.value ? edgesApi.replace(replacing.value.id, { ...body, name: body.name || undefined }) : edgesApi.create(body)
  },
  onSuccess: (c) => {
    created.value = c
    toast.success(t(replacing.value ? 'edges.add.replaced' : 'edges.add.created'))
    void view.refetch()
  },
})
const joined = computed(() => {
  const id = created.value?.edge.id
  const e = id ? edges.value.find((x) => x.id === id) : undefined
  return e && e.status !== 'pending' ? e : null
})

async function remove(e: PanelEdge) {
  const ok = await confirm({
    title: t('edges.remove.title', { name: e.name }),
    description: t('edges.remove.body'),
    confirmText: t('edges.remove.confirm'),
    destructive: true,
  })
  if (!ok) return
  await edgesApi.remove(e.id)
  toast.success(t('edges.remove.done'))
  void view.refetch()
}

// ---- settings ----
const s = reactive<Required<PanelEdgeSettings>>({
  cloudflare_only: true,
  nodes_via_edges: false,
  node_direct_fallback: true,
  rate_per_ip: 30,
  burst: 120,
  max_body_mb: 64,
  dns_sync: true,
})
watch(
  () => view.data.value?.settings,
  (v) => v && Object.assign(s, v),
  { immediate: true },
)
const saveSettings = useMutation({
  mutationFn: () => edgesApi.settings({ ...s }),
  onSuccess: (v) => {
    setView(v)
    toast.success(t('edges.settings.saved'))
  },
})

// ---- lockdown ----
const lock = computed(() => view.data.value?.lockdown)
const anyOnline = computed(() => edges.value.some((e) => e.status === 'online'))
const setLock = useMutation({
  mutationFn: (on: boolean) => edgesApi.lockdown(on),
  onSuccess: (v) => {
    setView(v)
    toast.success(t(v.lockdown.enabled ? 'edges.lockdown.onDone' : 'edges.lockdown.offDone'))
  },
})
const confirmLock = useMutation({
  mutationFn: edgesApi.confirmLockdown,
  onSuccess: (v) => {
    setView(v)
    toast.success(t('edges.lockdown.confirmed'))
  },
})
async function turnOn() {
  const ok = await confirm({
    title: t('edges.lockdown.askTitle'),
    description: t('edges.lockdown.askBody'),
    confirmText: t('edges.lockdown.turnOn'),
    destructive: true,
  })
  if (ok) setLock.mutate(true)
}

// ---- DNS ----
const dns = computed(() => view.data.value?.dns)
const sync = useMutation({
  mutationFn: edgesApi.syncDns,
  onSuccess: (r) => {
    toast.success(t('edges.dns.synced', { count: r.changes }))
    void view.refetch()
  },
})

const numCls =
  'h-11 w-full rounded-lg border border-input bg-card px-3 text-base outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 md:h-9 md:text-sm dark:bg-input/30'
</script>

<template>
  <PageHeader :title="t('nav.panelEdges')" :description="t('edges.subtitle')">
    <template #actions>
      <Button v-if="canWrite" class="h-10 md:h-8" @click="openAdd()"><Plus /> {{ t('edges.add.button') }}</Button>
    </template>
  </PageHeader>

  <QueryError v-if="view.isError.value && !view.data.value" :error="view.error.value" @retry="view.refetch()" />
  <SkeletonList v-else-if="view.isPending.value" :rows="3" class="rounded-xl border px-3" />
  <div v-else class="flex flex-col gap-6">
    <section :aria-label="t('edges.list')">
      <EmptyState v-if="!edges.length" :icon="Waypoints" :title="t('edges.empty')" :description="t('edges.emptyBody')">
        <Button v-if="canWrite" @click="openAdd()"><Plus /> {{ t('edges.add.button') }}</Button>
      </EmptyState>
      <ul v-else class="divide-y rounded-xl border bg-card">
        <li v-for="e in edges" :key="e.id" class="flex flex-col gap-3 p-4 sm:flex-row sm:items-center">
          <div class="min-w-0 flex-1">
            <p class="flex flex-wrap items-center gap-2 font-medium">
              {{ e.name }}
              <StatusBadge :status="statusOf(e)" :label="t(`edges.status.${e.status}`)" size="sm" />
            </p>
            <p class="text-xs text-muted-foreground">
              <span class="font-mono">{{ e.public_ip ?? t('edges.noIp') }}</span>
              <template v-if="e.version"> · {{ e.version }}</template>
              <template v-if="e.status === 'pending' && e.join_expires_at"> · {{ t('edges.keyExpires', { when: fmt.relative(e.join_expires_at) }) }}</template>
            </p>
          </div>
          <dl class="grid grid-cols-3 gap-4 text-sm sm:w-96">
            <div>
              <dt class="text-xs text-muted-foreground">{{ t('edges.rps') }}</dt>
              <dd class="tabular">{{ e.status === 'online' ? fmt.number(e.rps, { maximumFractionDigits: 1 }) : '-' }}</dd>
            </div>
            <div>
              <dt class="text-xs text-muted-foreground">{{ t('edges.memory') }}</dt>
              <dd class="tabular">{{ e.rss_bytes ? fmt.bytes(e.rss_bytes) : '-' }}</dd>
            </div>
            <div>
              <dt class="text-xs text-muted-foreground">{{ t('edges.lastSeen') }}</dt>
              <dd>
                <time v-if="e.last_seen_at" :datetime="e.last_seen_at" :title="fmt.dateTime(e.last_seen_at)">{{ fmt.relative(e.last_seen_at) }}</time>
                <span v-else class="text-muted-foreground">{{ t('ops.common.never') }}</span>
              </dd>
            </div>
          </dl>
          <div v-if="canWrite" class="flex gap-1">
            <Button v-if="e.status !== 'burned'" variant="outline" size="sm" class="h-10 md:h-8" @click="openAdd(e)"><Repeat /> {{ t('edges.replace') }}</Button>
            <Button variant="ghost" size="icon" class="size-10 md:size-8" :aria-label="t('edges.remove.aria', { name: e.name })" @click="remove(e)"><Trash2 /></Button>
          </div>
        </li>
      </ul>
    </section>

    <div class="grid gap-6 lg:grid-cols-2">
      <Card>
        <CardHeader>
          <CardTitle>{{ t('edges.dns.title') }}</CardTitle>
          <CardDescription>{{ t('edges.dns.subtitle') }}</CardDescription>
        </CardHeader>
        <CardContent class="flex flex-col gap-3 text-sm">
          <p>
            {{ t('edges.dns.record') }}: <span class="font-mono">{{ dns?.record || t('edges.dns.noRecord') }}</span>
          </p>
          <p class="text-muted-foreground">
            {{ dns?.last_sync_at ? t('edges.dns.lastSync', { when: fmt.relative(dns.last_sync_at) }) : t('edges.dns.never') }}
          </p>
          <p v-if="dns?.last_error" role="alert" class="rounded-lg bg-destructive/10 px-3 py-2 text-destructive">{{ dns.last_error }}</p>
          <ul v-if="dns?.warnings.length" class="flex flex-col gap-2">
            <li v-for="w in dns.warnings" :key="w" class="flex gap-2 rounded-lg bg-warning/15 px-3 py-2">
              <TriangleAlert class="mt-0.5 size-4 shrink-0" aria-hidden="true" /> {{ warnText(w) }}
            </li>
          </ul>
        </CardContent>
        <CardFooter v-if="canSettings">
          <Button variant="outline" :disabled="sync.isPending.value" @click="sync.mutate()">
            <RefreshCw :class="{ 'animate-spin': sync.isPending.value }" /> {{ t('edges.dns.sync') }}
          </Button>
        </CardFooter>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle class="flex items-center gap-2">
            <ShieldCheck v-if="lock?.enabled" class="size-4 text-success" aria-hidden="true" />
            <ShieldAlert v-else class="size-4 text-muted-foreground" aria-hidden="true" />
            {{ t('edges.lockdown.title') }}
          </CardTitle>
          <CardDescription>{{ t('edges.lockdown.subtitle') }}</CardDescription>
        </CardHeader>
        <CardContent class="flex flex-col gap-3 text-sm">
          <p v-if="lock?.enabled && lock.pending_until" role="status" class="rounded-lg bg-warning/15 px-3 py-2">
            {{ t('edges.lockdown.pending', { when: fmt.relative(lock.pending_until) }) }}
          </p>
          <p v-else-if="lock?.enabled" class="flex items-center gap-2"><CircleCheck class="size-4 text-success" /> {{ t('edges.lockdown.on') }}</p>
          <p v-else class="text-muted-foreground">{{ t('edges.lockdown.off') }}</p>
          <p v-if="!lock?.via_edge" class="text-muted-foreground">{{ t('edges.lockdown.notViaEdge') }}</p>
          <p class="text-[13px] text-muted-foreground">{{ t('edges.lockdown.firewall') }}</p>
        </CardContent>
        <CardFooter v-if="canSettings" class="flex flex-wrap gap-2">
          <Button v-if="lock?.enabled && lock.pending_until" :disabled="!lock.via_edge || confirmLock.isPending.value" @click="confirmLock.mutate()">
            {{ t('edges.lockdown.confirm') }}
          </Button>
          <Button v-if="lock?.enabled" variant="outline" :disabled="setLock.isPending.value" @click="setLock.mutate(false)">{{ t('edges.lockdown.turnOff') }}</Button>
          <Button v-else variant="destructive" :disabled="!lock?.via_edge || !anyOnline || setLock.isPending.value" @click="turnOn">
            {{ t('edges.lockdown.turnOn') }}
          </Button>
        </CardFooter>
      </Card>
    </div>

    <Card>
      <CardHeader>
        <CardTitle>{{ t('edges.settings.title') }}</CardTitle>
        <CardDescription>{{ t('edges.settings.subtitle') }}</CardDescription>
      </CardHeader>
      <CardContent class="grid gap-5 sm:grid-cols-2">
        <label v-for="k in ['cloudflare_only', 'dns_sync', 'nodes_via_edges', 'node_direct_fallback'] as const" :key="k" class="flex items-start gap-3">
          <Switch v-model="s[k]" :disabled="!canSettings || (k === 'node_direct_fallback' && !s.nodes_via_edges)" class="mt-0.5" />
          <span class="flex flex-col">
            <span class="text-sm font-medium">{{ t(`edges.settings.${k}`) }}</span>
            <span class="text-[13px] text-muted-foreground">{{ t(`edges.settings.${k}Hint`) }}</span>
          </span>
        </label>
        <div class="grid grid-cols-3 gap-3 sm:col-span-2">
          <div v-for="k in ['rate_per_ip', 'burst', 'max_body_mb'] as const" :key="k" class="flex flex-col gap-1.5">
            <label :for="`edge-${k}`" class="text-sm font-medium">{{ t(`edges.settings.${k}`) }}</label>
            <input :id="`edge-${k}`" v-model.number="s[k]" type="number" min="1" :disabled="!canSettings" :class="numCls" />
          </div>
        </div>
      </CardContent>
      <CardFooter v-if="canSettings">
        <Button :disabled="saveSettings.isPending.value" @click="saveSettings.mutate()">{{ t('edges.settings.save') }}</Button>
      </CardFooter>
    </Card>
  </div>

  <ResponsiveDialog
    v-model:open="adding"
    :title="t(replacing ? 'edges.add.replaceTitle' : 'edges.add.title', { name: replacing?.name ?? '' })"
    :description="t(replacing ? 'edges.add.replaceBody' : 'edges.add.body')"
    class="sm:max-w-2xl"
  >
    <div v-if="created" class="space-y-4">
      <p class="text-sm text-muted-foreground">{{ t('edges.add.run') }}</p>
      <!-- Proxies install only with login and password: the panel connects and runs the installer. -->
      <SshInstallPanel :token="created.join_token" role="edge" />
      <p class="text-[13px] text-muted-foreground">{{ t('edges.add.expires', { when: fmt.relative(created.expires_at) }) }}</p>
      <p v-if="joined" class="flex items-center gap-2 rounded-lg border border-success/40 bg-success/10 px-3 py-2 text-sm" role="status">
        <CircleCheck class="size-4 text-success" /> {{ t('edges.add.joined') }}
      </p>
      <p v-else class="flex items-center gap-2 rounded-lg border px-3 py-2 text-sm text-muted-foreground" role="status">
        <LoaderCircle class="size-4 animate-spin" /> {{ t('edges.add.waiting') }}
      </p>
    </div>
    <form v-else id="add-edge-form" class="grid gap-4 sm:grid-cols-2" @submit.prevent="create.mutate()">
      <div class="flex flex-col gap-1.5">
        <label for="edge-name" class="text-sm font-medium">{{ t('edges.add.name') }}</label>
        <input id="edge-name" v-model="form.name" maxlength="64" :required="!replacing" :class="numCls" />
      </div>
      <div class="flex flex-col gap-1.5">
        <label for="edge-ip" class="text-sm font-medium">{{ t('edges.add.ip') }}</label>
        <input id="edge-ip" v-model="form.ip" inputmode="decimal" placeholder="203.0.113.10" aria-describedby="edge-ip-hint" :class="numCls" />
        <p id="edge-ip-hint" class="text-[13px] text-muted-foreground">{{ t('edges.add.ipHint') }}</p>
      </div>
    </form>
    <template #footer>
      <Button v-if="created" size="lg" @click="adding = false">{{ t('common.close') }}</Button>
      <template v-else>
        <Button variant="outline" size="lg" @click="adding = false">{{ t('common.cancel') }}</Button>
        <Button size="lg" type="submit" form="add-edge-form" :disabled="create.isPending.value">{{ t(replacing ? 'edges.replace' : 'edges.add.create') }}</Button>
      </template>
    </template>
  </ResponsiveDialog>
</template>
