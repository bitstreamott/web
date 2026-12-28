<script setup lang="ts">
import { EllipsisVertical, Plus } from '@lucide/vue'
import { useMutation, useQuery, useQueryClient } from '@tanstack/vue-query'
import { computed, reactive } from 'vue'
import { useI18n } from 'vue-i18n'
import { toast } from 'vue-sonner'
import { domainsApi } from '@/api/domains'
import { errorMessage } from '@/api/errors'
import { settingsApi } from '@/api/ops'
import type { CloudflareDomain, CloudflareStatus, CloudflareZone } from '@/api/types'
import ResponsiveDialog from '@/components/common/ResponsiveDialog.vue'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { confirm } from '@/composables/useConfirm'
import PendingZones from '@/pages/domains/PendingZones.vue'
import { useNodes } from '@/pages/content/shared/lib'

/** The domains the panel uses and what each one is for. Every change saves at once and writes the DNS. */
const props = defineProps<{ status: CloudflareStatus; zones: CloudflareZone[] }>()
const { t } = useI18n()
const qc = useQueryClient()
const nodes = useNodes()
const servers = computed(() => (nodes.data.value ?? []).filter((n) => n.role !== 'proxy'))
const view = useQuery({ queryKey: ['domains'], queryFn: domainsApi.get, meta: { silent: true } })

const rows = computed(() => props.status.domains ?? [])
const free = computed(() => props.zones.filter((z) => !rows.value.some((d) => d.zone_id === z.id)))
const account = (id?: string) => (id ? (props.status.accounts?.find((a) => a.id === id)?.label ?? id) : '')
const pending = computed(() =>
  props.zones
    .filter((z) => z.status !== 'active' && z.name_servers?.length && rows.value.some((d) => d.zone_id === z.id))
    .map((z) => ({ name: z.name ?? '', name_servers: z.name_servers ?? [] })),
)
function usesOf(d: CloudflareDomain) {
  const out: string[] = []
  if (d.panel) out.push(t('ops.settings.cf.use.panel'))
  if (d.servers === 'all') out.push(t('ops.settings.cf.use.all'))
  if (d.servers === 'some' && d.node_ids?.length) out.push(t('ops.settings.cf.use.some', { names: d.node_ids.map((id) => servers.value.find((n) => n.id === id)?.name ?? `#${id}`).join(', ') }))
  return out.join(' · ') || t('ops.settings.cf.use.none')
}

const save = useMutation({
  // Then the records, port rules and certificates of every domain, or the new ones do not answer.
  mutationFn: async (domains: CloudflareDomain[]) => {
    const s = await settingsApi.updateCloudflare({ domains: domains.map((d) => ({ zone_id: d.zone_id, panel: d.panel, servers: d.servers, node_ids: d.node_ids ?? [] })) })
    qc.setQueryData(['cloudflare'], s)
    if (domains.length) await domainsApi.dns()
  },
  onSuccess: () => {
    form.open = false
    toast.success(t('ops.settings.cf.domainsSaved'))
  },
  onError: (e) => toast.error(errorMessage(e)),
  onSettled: () => {
    for (const k of ['nodes', 'domains', 'domains-verify', 'certificates']) void qc.invalidateQueries({ queryKey: [k] })
  },
})

const form = reactive<{ open: boolean; adding: boolean; zone_id: string; panel: boolean; servers: CloudflareDomain['servers']; node_ids: number[] }>({ open: false, adding: false, zone_id: '', panel: false, servers: 'all', node_ids: [] })
const formName = computed(() => rows.value.find((d) => d.zone_id === form.zone_id)?.name ?? '')
function show(d?: CloudflareDomain) {
  Object.assign(form, { open: true, adding: !d, zone_id: d?.zone_id ?? free.value[0]?.id ?? '', panel: d?.panel ?? true, servers: d?.servers ?? 'all', node_ids: [...(d?.node_ids ?? [])] })
}
/** The panel or apps address in this domain, or ''. It must change first. */
const inUse = (d?: CloudflareDomain) => {
  const p = view.data.value?.plan
  return [p?.admin_panel, p?.client_api].find((h) => h && (h === d?.name || h.endsWith(`.${d?.name}`))) ?? ''
}
const locked = computed(() => (form.adding ? '' : inUse(rows.value.find((d) => d.zone_id === form.zone_id))))
function toggle(id: number, on: boolean) {
  form.node_ids = on ? [...form.node_ids, id] : form.node_ids.filter((x) => x !== id)
}
function submit() {
  const d: CloudflareDomain = { zone_id: form.zone_id, panel: form.panel, servers: form.servers, node_ids: form.servers === 'some' ? form.node_ids : [] }
  save.mutate(form.adding ? [...rows.value, d] : rows.value.map((x) => (x.zone_id === d.zone_id ? { ...x, ...d } : x)))
}
function move(i: number, by: number) {
  const l = [...rows.value]
  const [x] = l.splice(i, 1)
  if (x) l.splice(i + by, 0, x)
  save.mutate(l)
}
async function askRemove(d: CloudflareDomain) {
  const used = inUse(d)
  if (used) {
    toast.error(t('ops.settings.cf.inUse', { host: used }))
    return
  }
  const ok = await confirm({ title: t('ops.settings.cf.stopTitle', { domain: d.name ?? '' }), description: t('ops.settings.cf.stopBody'), confirmText: t('ops.settings.cf.removeDomain'), destructive: true })
  if (ok) save.mutate(rows.value.filter((x) => x.zone_id !== d.zone_id))
}
</script>

<template>
  <section class="flex flex-col gap-3 border-t pt-5" aria-labelledby="cf-domains">
    <div class="flex flex-wrap items-start justify-between gap-2">
      <div class="min-w-0 flex-1 basis-60">
        <h3 id="cf-domains" class="text-sm font-bold">{{ t('ops.settings.cf.domains') }}</h3>
        <p class="text-[13px] text-muted-foreground">{{ t('ops.settings.cf.domainsHint') }}</p>
      </div>
      <Button variant="outline" size="sm" class="h-10 md:h-8" :disabled="!free.length || save.isPending.value" @click="show()"><Plus /> {{ t('ops.settings.cf.addDomain') }}</Button>
    </div>
    <PendingZones :zones="pending" />
    <p v-if="!rows.length" class="rounded-lg border border-dashed p-4 text-center text-sm text-muted-foreground">{{ t('ops.settings.cf.domainsEmpty') }}</p>
    <ul v-else class="divide-y rounded-lg border">
      <li v-for="(d, i) in rows" :key="d.zone_id" class="flex items-center gap-2 px-3 py-2.5">
        <div class="min-w-0 flex-1">
          <p class="font-medium [overflow-wrap:anywhere]">{{ d.name }} <span v-if="account(d.account)" class="text-xs font-normal text-muted-foreground">{{ account(d.account) }}</span></p>
          <p class="text-[13px] text-muted-foreground">{{ usesOf(d) }}</p>
        </div>
        <Button variant="outline" size="sm" class="h-10 md:h-8" :disabled="save.isPending.value" :aria-label="`${t('domainsPlan.edit')}: ${d.name}`" @click="show(d)">{{ t('domainsPlan.edit') }}</Button>
        <DropdownMenu>
          <DropdownMenuTrigger as-child>
            <Button variant="ghost" size="icon" class="size-10 md:size-8" :disabled="save.isPending.value" :aria-label="t('ops.settings.cf.more', { domain: d.name ?? '' })"><EllipsisVertical /></Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem v-if="i > 0" @select="move(i, -1)">{{ t('ops.settings.cf.moveUp') }}</DropdownMenuItem>
            <DropdownMenuItem v-if="i < rows.length - 1" @select="move(i, 1)">{{ t('ops.settings.cf.moveDown') }}</DropdownMenuItem>
            <DropdownMenuItem class="text-destructive" @select="askRemove(d)">{{ t('ops.settings.cf.removeDomain') }}</DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </li>
    </ul>
  </section>

  <ResponsiveDialog v-model:open="form.open" :title="form.adding ? t('ops.settings.cf.addDomain') : formName" :description="t('ops.settings.cf.useBody')">
    <form id="cf-domain" class="flex flex-col gap-4 pb-2" novalidate @submit.prevent="submit">
      <div v-if="form.adding" class="flex flex-col gap-1.5">
        <label for="cf-zone" class="text-sm font-medium">{{ t('ops.settings.cf.domain') }}</label>
        <select id="cf-zone" v-model="form.zone_id" class="h-11 rounded-lg border border-input bg-card px-3 text-base md:h-9 md:text-sm dark:bg-input/30">
          <option v-for="z in free" :key="z.id" :value="z.id">{{ z.name }}{{ z.account ? ` (${account(z.account)})` : '' }}</option>
        </select>
      </div>
      <div>
        <label class="flex min-h-10 items-center gap-2 text-sm">
          <Checkbox :model-value="form.panel" :disabled="Boolean(locked)" @update:model-value="(v) => (form.panel = v === true)" /> {{ t('ops.settings.cf.usePanel') }}
        </label>
        <p class="ps-6 text-[13px] text-muted-foreground">{{ locked ? t('ops.settings.cf.inUse', { host: locked }) : t('ops.settings.cf.usePanelHint') }}</p>
      </div>
      <fieldset class="flex flex-col">
        <legend class="mb-1 text-sm font-medium">{{ t('ops.settings.cf.useServers') }}</legend>
        <label v-for="m in ['all', 'some', 'none'] as const" :key="m" class="flex min-h-10 items-center gap-2 text-sm">
          <input v-model="form.servers" type="radio" name="cf-servers" :value="m" class="accent-primary" /> {{ t(`ops.settings.cf.servers.${m}`) }}
        </label>
        <div v-if="form.servers === 'some'" class="flex flex-wrap gap-x-5 rounded-lg bg-muted/50 px-3 py-1">
          <label v-for="n in servers" :key="n.id" class="flex min-h-10 items-center gap-2 text-sm">
            <Checkbox :model-value="form.node_ids.includes(n.id)" @update:model-value="(v) => toggle(n.id, v === true)" /> {{ n.name || n.hostname }}
          </label>
        </div>
      </fieldset>
    </form>
    <template #footer>
      <Button variant="outline" size="lg" @click="form.open = false">{{ t('common.cancel') }}</Button>
      <Button type="submit" form="cf-domain" size="lg" :disabled="!form.zone_id || save.isPending.value">{{ t(save.isPending.value ? 'domainsPlan.steps.dns' : 'domainsPlan.steps.submit') }}</Button>
    </template>
  </ResponsiveDialog>
</template>
