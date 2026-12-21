<script setup lang="ts">
import { ArrowDown, ArrowUp, Plus, Trash2 } from '@lucide/vue'
import { useMutation, useQueryClient } from '@tanstack/vue-query'
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { toast } from 'vue-sonner'
import { domainsApi } from '@/api/domains'
import { errorMessage } from '@/api/errors'
import { settingsApi } from '@/api/ops'
import type { CloudflareStatus, CloudflareZone } from '@/api/types'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { useNodes } from '@/pages/content/shared/lib'

/** Domains of the Cloudflare account: what each one covers (panel, servers). */
const props = defineProps<{ status: CloudflareStatus; zones: CloudflareZone[] }>()
const { t } = useI18n()
const qc = useQueryClient()
const nodes = useNodes()
const servers = computed(() => (nodes.data.value ?? []).filter((n) => n.role !== 'proxy'))

type Row = { zone_id: string; panel: boolean; servers: 'all' | 'none' | 'some'; node_ids: number[] }
const rows = ref<Row[]>([])
const baseline = ref('')
watch(
  () => props.status.domains,
  (ds) => {
    rows.value = (ds ?? []).map((d) => ({ zone_id: d.zone_id, panel: d.panel, servers: d.servers, node_ids: [...(d.node_ids ?? [])] }))
    baseline.value = JSON.stringify(rows.value)
  },
  { immediate: true },
)
const dirty = computed(() => JSON.stringify(rows.value) !== baseline.value)
const free = (r: Row) => props.zones.filter((z) => z.id === r.zone_id || !rows.value.some((x) => x.zone_id === z.id))

const accountLabel = (id: string) => props.status.accounts?.find((a) => a.id === id)?.label ?? id

function add() {
  const z = props.zones.find((z) => !rows.value.some((x) => x.zone_id === z.id))
  rows.value.push({ zone_id: z?.id ?? '', panel: false, servers: 'all', node_ids: [] })
}
function move(i: number, by: number) {
  const [r] = rows.value.splice(i, 1)
  rows.value.splice(i + by, 0, r!)
}
function toggleNode(r: Row, id: number, on: boolean) {
  r.node_ids = on ? [...r.node_ids.filter((x) => x !== id), id] : r.node_ids.filter((x) => x !== id)
}

const save = useMutation({
  // Then write the records, Origin Rules and certificates of every domain
  // (the plan's hosts in each panel domain), or the new domains do not answer.
  mutationFn: async () => {
    const s = await settingsApi.updateCloudflare({ domains: rows.value.filter((r) => r.zone_id) })
    qc.setQueryData(['cloudflare'], s)
    await domainsApi.dns()
    return s
  },
  onSuccess: () => {
    void qc.invalidateQueries({ queryKey: ['nodes'] })
    void qc.invalidateQueries({ queryKey: ['domains'] })
    toast.success(t('ops.settings.cf.domainsSaved'))
  },
  onError: (e) => toast.error(errorMessage(e)),
})
</script>

<template>
  <section class="flex flex-col gap-3 border-t pt-5" aria-labelledby="cf-domains">
    <div>
      <h3 id="cf-domains" class="text-sm font-medium">{{ t('ops.settings.cf.domains') }}</h3>
      <p class="text-[13px] text-muted-foreground">{{ t('ops.settings.cf.domainsHint') }}</p>
    </div>
    <p v-if="!rows.length" class="rounded-lg border border-dashed p-4 text-center text-sm text-muted-foreground">{{ t('ops.settings.cf.domainsEmpty') }}</p>
    <div v-for="(r, i) in rows" :key="i" class="flex flex-col gap-3 rounded-lg border p-3">
      <div class="flex items-end gap-2">
        <div class="flex min-w-0 flex-1 flex-col gap-1.5">
          <label :for="`cf-zone-${i}`" class="text-sm font-medium">{{ t('ops.settings.cf.domain') }}</label>
          <select :id="`cf-zone-${i}`" v-model="r.zone_id" class="h-11 rounded-lg border border-input bg-card px-3 text-base md:h-9 md:text-sm dark:bg-input/30">
            <option value="" disabled>{{ t('ops.settings.cf.pickZone') }}</option>
            <option v-for="z in free(r)" :key="z.id" :value="z.id">{{ z.name }}{{ z.account ? ` (${accountLabel(z.account)})` : '' }}</option>
          </select>
        </div>
        <Button variant="ghost" size="icon" :disabled="i === 0" :aria-label="t('ops.settings.cf.moveUp')" @click="move(i, -1)"><ArrowUp /></Button>
        <Button variant="ghost" size="icon" :disabled="i === rows.length - 1" :aria-label="t('ops.settings.cf.moveDown')" @click="move(i, 1)"><ArrowDown /></Button>
        <Button variant="ghost" size="icon" class="text-destructive" :aria-label="t('ops.settings.cf.removeDomain')" @click="rows.splice(i, 1)"><Trash2 /></Button>
      </div>
      <label class="flex min-h-10 items-center gap-2 text-sm">
        <Checkbox :model-value="r.panel" @update:model-value="(v) => (r.panel = v === true)" /> {{ t('ops.settings.cf.usePanel') }}
      </label>
      <fieldset class="flex flex-col gap-1.5">
        <legend class="mb-1 text-sm font-medium">{{ t('ops.settings.cf.useServers') }}</legend>
        <div class="flex flex-wrap gap-x-5">
          <label v-for="m in ['all', 'some', 'none'] as const" :key="m" class="flex min-h-10 items-center gap-2 text-sm">
            <input v-model="r.servers" type="radio" :name="`cf-servers-${i}`" :value="m" class="accent-primary" /> {{ t(`ops.settings.cf.servers.${m}`) }}
          </label>
        </div>
        <div v-if="r.servers === 'some'" class="flex flex-wrap gap-x-5 rounded-lg bg-muted/50 px-3 py-1">
          <label v-for="n in servers" :key="n.id" class="flex min-h-10 items-center gap-2 text-sm">
            <Checkbox :model-value="r.node_ids.includes(n.id)" @update:model-value="(v) => toggleNode(r, n.id, v === true)" /> {{ n.name || n.hostname }}
          </label>
        </div>
      </fieldset>
    </div>
    <div class="flex flex-wrap justify-between gap-2">
      <Button variant="outline" size="sm" :disabled="rows.length >= zones.length" @click="add"><Plus /> {{ t('ops.settings.cf.addDomain') }}</Button>
      <Button size="sm" :disabled="!dirty || save.isPending.value" @click="save.mutate()">{{ t('ops.settings.cf.saveDomains') }}</Button>
    </div>
  </section>
</template>
