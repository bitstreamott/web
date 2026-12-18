<script setup lang="ts">
import { ArrowDown, ArrowUp, LoaderCircle, Plus, Server, Trash2 } from '@lucide/vue'
import { useMutation, useQuery, useQueryClient } from '@tanstack/vue-query'
import { reactive, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { RouterLink } from 'vue-router'
import { toast } from 'vue-sonner'
import { domainsApi } from '@/api/domains'
import { errorMessage } from '@/api/errors'
import { opsNodesApi, settingsApi } from '@/api/ops'
import type { Node } from '@/api/types'
import QueryError from '@/components/common/QueryError.vue'
import SkeletonForm from '@/components/common/skeletons/SkeletonForm.vue'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Switch } from '@/components/ui/switch'
import PendingZones from './PendingZones.vue'

/**
 * The streaming domains of every server, in order of use (the first is the main one).
 * Saving tests Cloudflare first, adds missing domains to it, saves the server, then writes DNS and certificates.
 */
const { t } = useI18n()
const qc = useQueryClient()
const nodes = useQuery({ queryKey: ['nodes', 'all'], queryFn: () => opsNodesApi.list({ per_page: 200 }).then((r) => r.data) })

// Edited copies per server. wildcard.* entries are kept as they are but not shown.
type Draft = { domains: string[]; hidden: string[]; proxied: boolean; random: boolean; dirty: boolean }
const drafts = reactive<Record<number, Draft>>({})
watch(
  () => nodes.data.value,
  (ns) => {
    for (const n of ns ?? []) {
      if (drafts[n.id]?.dirty) continue
      const all = n.domains?.length ? n.domains : n.public_host ? [n.public_host] : []
      drafts[n.id] = { domains: all.filter((d) => !d.startsWith('wildcard.')), hidden: all.filter((d) => d.startsWith('wildcard.')), proxied: n.domain_proxied ?? false, random: n.random_domain ?? false, dirty: false }
    }
  },
  { immediate: true },
)
const edit = (id: number, fn: (d: Draft) => void) => {
  const d = drafts[id]
  if (!d) return
  fn(d)
  d.dirty = true
}
const move = (id: number, i: number, by: number) =>
  edit(id, (d) => {
    const [x] = d.domains.splice(i, 1)
    if (x !== undefined) d.domains.splice(i + by, 0, x)
  })

const pending = ref<{ name: string; name_servers: string[] }[]>([])
const saving = ref<number | null>(null)
const save = useMutation({
  mutationFn: async (n: Node) => {
    saving.value = n.id
    const d = drafts[n.id] as Draft
    const domains = [...new Set(d.domains.map((x) => x.trim().toLowerCase()).filter(Boolean))]
    // Cloudflare first: nothing is saved when it refuses.
    const prep = domains.length ? await settingsApi.cloudflarePrepare(domains.map((host) => ({ host, node_id: n.id }))) : { connected: false, pending: [] }
    pending.value = prep.pending
    await opsNodesApi.update(n.id, { domains: [...domains, ...d.hidden], domain_proxied: d.proxied, random_domain: d.random })
    if (prep.connected) await domainsApi.dns()
    return { domains, connected: prep.connected }
  },
  onSuccess: (r, n) => {
    const d = drafts[n.id]
    if (d) d.dirty = false
    void qc.invalidateQueries({ queryKey: ['nodes'] })
    void qc.invalidateQueries({ queryKey: ['domain-links'] })
    toast.success(r.connected ? t('domainsPlan.servers.savedDns', { name: n.name }) : t('domainsPlan.servers.saved', { name: n.name }))
  },
  onError: (e) => toast.error(errorMessage(e)),
  onSettled: () => (saving.value = null),
})
</script>

<template>
  <QueryError v-if="nodes.error.value" :error="nodes.error.value" @retry="nodes.refetch()" />
  <SkeletonForm v-else-if="nodes.isPending.value" :fields="3" />
  <Card v-else>
    <CardHeader>
      <CardTitle class="flex items-center gap-2"><Server class="size-4 text-muted-foreground" aria-hidden="true" /> {{ t('domainsPlan.servers.title') }}</CardTitle>
      <CardDescription>{{ t('domainsPlan.servers.subtitle') }}</CardDescription>
    </CardHeader>
    <CardContent class="flex flex-col gap-4">
      <PendingZones :zones="pending" />
      <p v-if="!nodes.data.value?.length" class="text-sm text-muted-foreground">{{ t('domainsPlan.servers.none') }}</p>
      <section v-for="n in nodes.data.value ?? []" :key="n.id" class="flex flex-col gap-3 rounded-lg border p-4" :aria-label="n.name">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <RouterLink :to="`/nodes/${n.id}`" class="font-medium hover:underline">{{ n.name || n.hostname }}</RouterLink>
        </div>
        <label class="flex items-start gap-3 text-sm">
          <Switch class="mt-0.5" :model-value="drafts[n.id]?.proxied ?? false" @update:model-value="(v) => edit(n.id, (d) => (d.proxied = Boolean(v)))" />
          <span class="flex flex-col gap-0.5">
            <span class="font-medium">{{ t('domainsPlan.servers.proxied') }}</span>
            <span class="text-[13px] text-muted-foreground">{{ t('domainsPlan.servers.proxiedHint') }}</span>
          </span>
        </label>
        <div v-if="(drafts[n.id]?.domains.length ?? 0) > 1" class="flex flex-col gap-1.5">
          <span class="text-sm font-medium">{{ t('domainsPlan.servers.mode') }}</span>
          <div class="flex flex-wrap gap-2" role="radiogroup" :aria-label="t('domainsPlan.servers.mode')">
            <button
              v-for="m in (['order', 'random'] as const)"
              :key="m"
              type="button"
              role="radio"
              :aria-checked="(drafts[n.id]?.random ?? false) === (m === 'random')"
              :class="['flex min-w-40 flex-1 flex-col items-start rounded-lg border px-3 py-2 text-left text-sm transition-colors', (drafts[n.id]?.random ?? false) === (m === 'random') ? 'border-primary bg-primary/5' : 'hover:bg-muted']"
              @click="edit(n.id, (d) => (d.random = m === 'random'))"
            >
              <span class="font-medium">{{ t(`domainsPlan.servers.modes.${m}`) }}</span>
              <span class="text-[13px] text-muted-foreground">{{ t(`domainsPlan.servers.modes.${m}Hint`) }}</span>
            </button>
          </div>
          <p class="text-[13px] text-muted-foreground">{{ t('domainsPlan.servers.failover') }}</p>
        </div>
        <ol class="flex flex-col gap-2">
          <li v-for="(x, i) in drafts[n.id]?.domains ?? []" :key="i" class="flex items-center gap-1.5">
            <span class="w-14 shrink-0 text-xs text-muted-foreground">{{ i === 0 ? t('domainsPlan.servers.main') : t('domainsPlan.servers.backup') }}</span>
            <input
              :value="x"
              class="h-10 min-w-0 flex-1 rounded-lg border border-input bg-card px-3 font-mono text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 md:h-9 dark:bg-input/30"
              :aria-label="t('domainsPlan.servers.domain')"
              placeholder="s1.example.com"
              autocapitalize="off"
              spellcheck="false"
              @input="edit(n.id, (d) => (d.domains[i] = ($event.target as HTMLInputElement).value))"
            />
            <Button variant="ghost" size="icon" :disabled="i === 0" :aria-label="t('ops.settings.cf.moveUp')" @click="move(n.id, i, -1)"><ArrowUp /></Button>
            <Button variant="ghost" size="icon" :disabled="i === (drafts[n.id]?.domains.length ?? 0) - 1" :aria-label="t('ops.settings.cf.moveDown')" @click="move(n.id, i, 1)"><ArrowDown /></Button>
            <Button variant="ghost" size="icon" class="text-destructive" :aria-label="t('domainsPlan.servers.remove', { domain: x })" @click="edit(n.id, (d) => d.domains.splice(i, 1))"><Trash2 /></Button>
          </li>
        </ol>
        <div class="flex flex-wrap items-center justify-between gap-2">
          <Button variant="outline" size="sm" @click="edit(n.id, (d) => d.domains.push(''))"><Plus /> {{ t('domainsPlan.servers.add') }}</Button>
          <Button size="sm" :disabled="!drafts[n.id]?.dirty || saving !== null" @click="save.mutate(n)">
            <LoaderCircle v-if="saving === n.id" class="animate-spin" aria-hidden="true" /> {{ t('domainsPlan.servers.save') }}
          </Button>
        </div>
      </section>
    </CardContent>
  </Card>
</template>
