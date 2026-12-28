<script setup lang="ts">
import { LoaderCircle, Plus } from '@lucide/vue'
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { toast } from 'vue-sonner'
import { opsNodesApi } from '@/api/ops'
import type { Node } from '@/api/types'
import ResponsiveDialog from '@/components/common/ResponsiveDialog.vue'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Switch } from '@/components/ui/switch'
import PendingZones from './PendingZones.vue'
import SaveProgress from './SaveProgress.vue'
import { useAddressSave } from './useAddressSave'

/** The video addresses of one server: a box per domain, the first checked is the main one. */
const props = defineProps<{ node: Node; zones: string[]; connected: boolean; hide?: boolean }>()
const open = defineModel<boolean>('open', { default: false })
const { t } = useI18n()
const s = useAddressSave()

type Row = { host: string; on: boolean }
const rows = ref<Row[]>([])
const had = ref<string[]>([]) // what the server has now, without the wildcard names
const hidden = ref<string[]>([]) // wildcard.* names are made on the server page and stay as they are
const proxied = ref(true)
const random = ref(false)
const typed = ref('')
watch(open, (o) => {
  if (!o) return
  s.reset()
  typed.value = ''
  const all = props.node.domains?.length ? props.node.domains : props.node.public_host ? [props.node.public_host] : []
  had.value = all.filter((d) => !d.startsWith('wildcard.'))
  hidden.value = all.filter((d) => d.startsWith('wildcard.'))
  const prefix = had.value.find((d) => d.split('.').length > 2)?.split('.')[0] ?? `s${props.node.id}`
  const more = props.zones.map((z) => `${prefix}.${z}`).filter((h) => !had.value.includes(h))
  rows.value = [...had.value.map((host) => ({ host, on: true })), ...more.map((host) => ({ host, on: false }))]
  proxied.value = props.hide || !had.value.length ? true : (props.node.domain_proxied ?? false)
  random.value = props.node.random_domain ?? false
}, { immediate: true })

const chosen = computed(() => rows.value.filter((r) => r.on).map((r) => r.host))
const dropped = computed(() => had.value.filter((h) => !chosen.value.includes(h)))
const changed = computed(
  () =>
    chosen.value.join() !== had.value.join() || proxied.value !== (props.node.domain_proxied ?? false) || random.value !== (props.node.random_domain ?? false) || Boolean(s.failed.value),
)
function addTyped() {
  const host = typed.value.trim().toLowerCase()
  if (!host) return
  const r = rows.value.find((x) => x.host === host)
  if (r) r.on = true
  else rows.value.push({ host, on: true })
  typed.value = ''
}
function first(r: Row) {
  rows.value = [r, ...rows.value.filter((x) => x !== r)]
}

async function submit() {
  addTyped()
  if (!chosen.value.length || !changed.value || s.busy.value) return
  const id = props.node.id
  const domains = [...chosen.value]
  const ok = await s.run(
    domains.map((host) => ({ host, node_id: id })),
    () => opsNodesApi.update(id, { domains: [...domains, ...hidden.value], domain_proxied: proxied.value, random_domain: random.value }),
  )
  if (!ok) return
  toast.success(t('domainsPlan.video.saved', { name: props.node.name }))
  if (!s.pending.value.length) open.value = false
}
</script>

<template>
  <ResponsiveDialog v-model:open="open" class="sm:max-w-xl" :title="t('domainsPlan.video.title', { name: node.name || node.hostname })" :description="t('domainsPlan.video.body')">
    <form id="video-form" class="flex flex-col gap-4 pb-2" novalidate @submit.prevent="submit">
      <ul v-if="rows.length" class="divide-y rounded-lg border">
        <li v-for="r in rows" :key="r.host" class="flex min-h-11 items-center gap-3 px-3">
          <label class="flex min-w-0 flex-1 items-center gap-3 py-2.5">
            <Checkbox :model-value="r.on" @update:model-value="(v) => (r.on = v === true)" />
            <span class="min-w-0 font-mono text-sm [overflow-wrap:anywhere]">{{ r.host }}</span>
          </label>
          <button v-if="!connected && r.on && r.host !== chosen[0]" type="button" class="shrink-0 text-[13px] text-primary underline-offset-4 hover:underline" @click="first(r)">{{ t('domainsPlan.video.makeMain') }}</button>
          <span v-else-if="r.on && !random" class="shrink-0 text-xs text-muted-foreground">{{ t(r.host === chosen[0] ? 'domainsPlan.servers.main' : 'domainsPlan.servers.backup') }}</span>
        </li>
      </ul>
      <p v-if="!chosen.length" class="text-[13px] text-destructive">{{ t('domainsPlan.video.one') }}</p>
      <p v-if="chosen.length && dropped.length" class="rounded-lg bg-muted/60 px-3 py-2.5 text-sm text-muted-foreground">{{ t('domainsPlan.video.dropped', { hosts: dropped.join(', ') }) }}</p>
      <label class="flex items-start justify-between gap-4">
        <span>
          <span class="block text-sm font-medium">{{ t('domainsPlan.hide.label') }}</span>
          <span class="block text-[13px] text-muted-foreground">{{ t('domainsPlan.hide.videoHint') }}</span>
        </span>
        <Switch v-model="proxied" />
      </label>
      <details :open="!rows.length" class="rounded-lg border px-3">
        <summary class="cursor-pointer py-2.5 text-sm font-medium">{{ t('domainsPlan.video.more') }}</summary>
        <div class="flex flex-col gap-4 pb-3">
          <div class="flex flex-col gap-1.5">
            <label for="video-typed" class="text-sm font-medium">{{ t('domainsPlan.video.typed') }}</label>
            <div class="flex gap-2">
              <input
                id="video-typed"
                v-model="typed"
                placeholder="s1.example.com"
                autocapitalize="off"
                autocomplete="off"
                spellcheck="false"
                inputmode="url"
                class="h-11 min-w-0 flex-1 rounded-lg border border-input bg-card px-3 font-mono text-base outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 md:h-9 md:text-sm dark:bg-input/30"
                @keydown.enter.prevent="addTyped"
              />
              <Button type="button" variant="outline" class="h-11 md:h-9" :disabled="!typed.trim()" @click="addTyped"><Plus /> {{ t('domainsPlan.video.add') }}</Button>
            </div>
          </div>
          <fieldset class="flex flex-col gap-1">
            <legend class="mb-1 text-sm font-medium">{{ t('domainsPlan.servers.mode') }}</legend>
            <label v-for="m in [false, true]" :key="String(m)" class="flex min-h-10 items-start gap-2 text-sm">
              <input v-model="random" type="radio" name="video-mode" :value="m" class="mt-1 accent-primary" />
              <span>
                {{ t(`domainsPlan.servers.modes.${m ? 'random' : 'order'}`) }}
                <span class="block text-[13px] text-muted-foreground">{{ t(`domainsPlan.servers.modes.${m ? 'random' : 'order'}Hint`) }}</span>
              </span>
            </label>
          </fieldset>
          <p class="text-[13px] text-muted-foreground">{{ t('domainsPlan.servers.failover') }}{{ connected ? ` ${t('domainsPlan.video.order')}` : '' }}</p>
        </div>
      </details>
      <p v-if="!connected" class="text-[13px] text-muted-foreground">{{ t('domainsPlan.change.byHand') }}</p>
      <SaveProgress :step="s.step.value" :failed="s.failed.value" :busy="s.busy.value" />
      <PendingZones :zones="s.pending.value" />
    </form>
    <template #footer>
      <Button variant="outline" size="lg" @click="open = false">{{ t(s.pending.value.length ? 'common.close' : 'common.cancel') }}</Button>
      <Button type="submit" form="video-form" size="lg" :disabled="(!chosen.length && !typed.trim()) || (!changed && !typed.trim()) || s.busy.value">
        <LoaderCircle v-if="s.busy.value" class="animate-spin" aria-hidden="true" /> {{ t(s.failed.value ? 'domainsPlan.steps.retry' : 'domainsPlan.steps.submit') }}
      </Button>
    </template>
  </ResponsiveDialog>
</template>
