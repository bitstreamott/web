<script setup lang="ts">
import { FileClock, Play, Shield, Users, Wrench, type LucideIcon } from '@lucide/vue'
import { useQuery } from '@tanstack/vue-query'
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { RouterLink } from 'vue-router'
import { toast } from 'vue-sonner'
import { nodesApi, streamsApi } from '@/api/content'
import { toastError } from '@/api/errors'
import { inChunks, toolsApi, type Reauth } from '@/api/tools'
import { api } from '@/api/client'
import { linesApi } from '@/api/ops'
import type { StreamBulkAction, StreamHealthSummary } from '@/api/types'
import PageHeader from '@/components/common/PageHeader.vue'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { confirm } from '@/composables/useConfirm'
import { useFormat } from '@/composables/useFormat'
import { useAuthStore } from '@/stores/auth'
import FilterSelect from '@/pages/content/shared/FilterSelect.vue'
import SearchSelect from '@/pages/content/shared/SearchSelect.vue'
import StrongConfirm from './StrongConfirm.vue'

/** Quick tools: one row per action, grouped in tabs. Every action asks before it runs. */
const { t } = useI18n()
const fmt = useFormat()
const auth = useAuthStore()
const nodes = useQuery({ queryKey: ['tools', 'nodes'], queryFn: () => nodesApi.all(), enabled: () => auth.can('nodes:read') })
const nodeOptions = computed(() => (nodes.data.value ?? []).map((n) => ({ value: String(n.id), label: n.name ?? String(n.id) })))

const busy = ref('')
async function simple(key: string, fn: () => Promise<string>, opts: { destructive?: boolean } = {}) {
  const ok = await confirm({ title: t(`tools.quick.${key}.confirm`), confirmText: t('tools.quick.run'), destructive: opts.destructive })
  if (!ok) return
  busy.value = key
  try {
    toast.success(await fn())
  } catch (e) {
    toastError(e)
  } finally {
    busy.value = ''
  }
}

// Strong confirms: word and/or password again.
const strong = ref<{ key: string; word?: string; reauth: boolean; run: (a: Reauth) => Promise<string> } | null>(null)
const strongOpen = computed({ get: () => strong.value !== null, set: (v) => !v && (strong.value = null) })
async function runStrong(a: Reauth) {
  const s = strong.value!
  const msg = await s.run(a)
  strong.value = null
  toast.success(msg)
}
const WORD = computed(() => t('tools.quick.word'))

const lineId = ref<number | null>(null)
const streamId = ref<number | null>(null)
const findLine = (q: string) => linesApi.list({ q, per_page: 20 }).then((r) => r.data.map((l) => ({ value: l.id, label: l.username ?? `#${l.id}` })))
const findStream = (q: string) => streamsApi.list({ q, per_page: 20 }).then((r) => r.data.map((s) => ({ value: s.id, label: s.name })))
const restartNode = ref('')
const logDays = ref(30)
const health = ref<StreamHealthSummary | null>(null)

const bulk = async (ids: number[], action: StreamBulkAction) => {
  const r = await inChunks(ids, 50, (c) => streamsApi.bulk(c, action), () => {})
  return t(action === 'stop' ? 'tools.quick.stopped' : 'tools.quick.restarted', { ok: r.succeeded.length, failed: r.failed.length })
}
/** Live channels by health color, every page. */
async function idsByHealth(h: 'live' | 'red') {
  const ids: number[] = []
  for (let page = 1; ; page++) {
    const r = await streamsApi.list({ health: h, per_page: 500, page })
    ids.push(...r.data.map((s) => s.id))
    if (!r.data.length || ids.length >= r.meta.total) return ids
  }
}
const byHealth = (key: string, h: 'live' | 'red', action: StreamBulkAction, destructive = false) =>
  simple(key, async () => bulk(await idsByHealth(h), action), { destructive })

const restart = () =>
  simple('restart', async () => {
    const f = { node_id: restartNode.value ? Number(restartNode.value) : undefined }
    const ids = (await Promise.all((['live', 'radio', 'created'] as const).map((k) => toolsApi.match(k, f)))).flatMap((r) => r.ids)
    return bulk(ids, 'restart')
  })
const killAll = () => simple('killAll', async () => t('tools.quick.killed', { count: (await toolsApi.killConnections({ all: true })).killed }), { destructive: true })
const killOne = () =>
  simple('killOne', async () => {
    const r = lineId.value
      ? await api<{ killed: number }>(`/lines/${lineId.value}/kill`, { method: 'POST' })
      : await toolsApi.killConnections({ content_id: Number(streamId.value) })
    return t('tools.quick.killed', { count: r.killed })
  })
const flush = (targets: string[], key: string) => simple(key, async () => (await toolsApi.flushCache(targets), t('tools.quick.done')))
const expired = (action: 'disable' | 'delete') =>
  (strong.value = {
    key: action === 'delete' ? 'expiredDelete' : 'expiredDisable',
    word: action === 'delete' ? WORD.value : undefined,
    reauth: true,
    run: async (a) => t('tools.quick.lines', { count: (await toolsApi.expiredLines(action, a)).lines }),
  })
const clearLogs = () =>
  (strong.value = {
    key: 'clearLogs',
    word: WORD.value,
    reauth: true,
    run: async (a) => {
      const r = await toolsApi.clearLogs(logDays.value, a)
      return t('tools.quick.logsCleared', { count: fmt.number(r.log_events + r.connection_history) })
    },
  })
const unblock = () =>
  (strong.value = { key: 'unblock', word: WORD.value, reauth: false, run: async () => t('tools.quick.unblocked', { count: (await toolsApi.unblockIps()).unblocked }) })
async function checkHealth() {
  busy.value = 'health'
  try {
    health.value = await toolsApi.streamHealth()
  } catch (e) {
    toastError(e)
  } finally {
    busy.value = ''
  }
}

interface Tool {
  key: string
  perm: string
  run: () => unknown
  danger?: boolean
  disabled?: () => boolean
}
interface Tab {
  key: string
  icon: LucideIcon
  tools: Tool[]
}
const tabs = computed<Tab[]>(() =>
  (
    [
      {
        key: 'streams',
        icon: Play,
        tools: [
          { key: 'restart', perm: 'streams:write', run: restart },
          { key: 'restartLive', perm: 'streams:write', run: () => byHealth('restartLive', 'live', 'restart') },
          { key: 'restartDown', perm: 'streams:write', run: () => byHealth('restartDown', 'red', 'restart') },
          { key: 'stopLive', perm: 'streams:write', danger: true, run: () => byHealth('stopLive', 'live', 'stop', true) },
          { key: 'stopDown', perm: 'streams:write', run: () => byHealth('stopDown', 'red', 'stop') },
          { key: 'health', perm: 'streams:read', run: checkHealth },
          { key: 'killAll', perm: 'connections:kill', danger: true, run: killAll },
          { key: 'killOne', perm: 'connections:kill', run: killOne, disabled: () => !lineId.value && !streamId.value },
        ],
      },
      {
        key: 'lines',
        icon: Users,
        tools: [
          { key: 'expiredDisable', perm: 'lines:write', run: () => expired('disable') },
          { key: 'expiredDelete', perm: 'lines:write', danger: true, run: () => expired('delete') },
        ],
      },
      { key: 'logs', icon: FileClock, tools: [{ key: 'clearLogs', perm: 'logs:write', danger: true, run: clearLogs, disabled: () => !logDays.value }] },
      {
        key: 'general',
        icon: Wrench,
        tools: [
          { key: 'flush', perm: 'settings:write', run: () => flush(['all'], 'flush') },
          { key: 'playlists', perm: 'settings:write', run: () => flush(['playlists'], 'playlists') },
          { key: 'epg', perm: 'settings:write', run: () => flush(['epg'], 'epg') },
        ],
      },
      { key: 'security', icon: Shield, tools: [{ key: 'unblock', perm: 'security:write', danger: true, run: unblock }] },
    ] as Tab[]
  )
    .map((tab) => ({ ...tab, tools: tab.tools.filter((x) => auth.can(x.perm)) }))
    .filter((tab) => tab.tools.length),
)
const tab = ref('streams')
watch(tabs, (v) => v.length && !v.some((x) => x.key === tab.value) && (tab.value = v[0]!.key), { immediate: true })
const inputCls =
  'h-10 w-full rounded-lg border border-input bg-card px-3 text-base outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 md:h-9 md:text-sm dark:bg-input/30'
</script>

<template>
  <PageHeader pinned :title="t('nav.quickTools')" :description="t('tools.quick.subtitle')">
    <template v-if="auth.can('tools:write')" #actions>
      <Button variant="outline" as-child><RouterLink to="/tools/streams">{{ t('nav.streamTools') }}</RouterLink></Button>
    </template>
  </PageHeader>
  <Card class="gap-0 overflow-hidden py-0">
    <Tabs v-model="tab">
      <TabsList class="h-auto w-full justify-start gap-1 overflow-x-auto overflow-y-hidden rounded-none border-b bg-muted/40 p-1">
        <TabsTrigger v-for="x in tabs" :key="x.key" :value="x.key" class="h-10 flex-none px-4 sm:flex-1">
          <component :is="x.icon" aria-hidden="true" />{{ t(`tools.quick.tab.${x.key}`) }}
        </TabsTrigger>
      </TabsList>
      <TabsContent v-for="x in tabs" :key="x.key" :value="x.key" class="grid gap-x-10 p-4 sm:p-6 lg:grid-cols-2">
        <div v-for="tool in x.tools" :key="tool.key" class="flex flex-col gap-3 border-b py-4 last:border-b-0 lg:[&:nth-last-child(2):nth-child(odd)]:border-b-0">
          <div class="flex items-center gap-4">
            <div class="min-w-0 flex-1">
              <p class="font-medium" :class="tool.danger && 'text-destructive'">{{ t(`tools.quick.${tool.key}.title`) }}</p>
              <p class="text-sm text-muted-foreground">{{ t(`tools.quick.${tool.key}.body`) }}</p>
            </div>
            <Button class="w-28 shrink-0" :variant="tool.danger ? 'destructive' : 'default'" :disabled="!!busy || tool.disabled?.()" @click="tool.run()">
              {{ busy === tool.key ? t('tools.quick.running') : t('tools.quick.run') }}
            </Button>
          </div>
          <template v-if="tool.key === 'killOne'">
            <div class="grid gap-2 sm:grid-cols-2">
              <div class="flex flex-col gap-1 text-sm"><span id="qt-line">{{ t('tools.quick.lineId') }}</span><SearchSelect v-model="lineId" cache-key="qt-line" :fetch="findLine" described-by="qt-line" clearable @pick="streamId = null" /></div>
              <div class="flex flex-col gap-1 text-sm"><span id="qt-stream">{{ t('tools.quick.streamId') }}</span><SearchSelect v-model="streamId" cache-key="qt-stream" :fetch="findStream" described-by="qt-stream" clearable @pick="lineId = null" /></div>
            </div>
          </template>
          <FilterSelect v-else-if="tool.key === 'restart'" v-model="restartNode" :label="t('tools.common.node')" :options="nodeOptions" />
          <label v-else-if="tool.key === 'clearLogs'" class="flex max-w-48 flex-col gap-1 text-sm">
            {{ t('tools.quick.days') }}<input v-model.number="logDays" type="number" min="1" max="3650" :class="inputCls" />
          </label>
          <dl v-else-if="tool.key === 'health' && health" class="grid grid-cols-2 gap-1 rounded-lg bg-muted/40 p-3 text-sm" aria-live="polite">
            <dt class="font-medium">{{ t('tools.quick.total') }}</dt>
            <dd class="text-right font-medium tabular">{{ fmt.number(health.total) }}</dd>
            <template v-for="(n, s) in health.states" :key="s">
              <dt class="text-muted-foreground">{{ t(`tools.quick.state.${s}`) }}</dt>
              <dd class="text-right tabular">{{ fmt.number(n) }}</dd>
            </template>
          </dl>
        </div>
      </TabsContent>
    </Tabs>
  </Card>
  <StrongConfirm
    v-model:open="strongOpen"
    :title="strong ? t(`tools.quick.${strong.key}.confirm`) : ''"
    :word="strong?.word"
    :reauth="strong?.reauth"
    :confirm-text="t('tools.quick.run')"
    :run="runStrong"
  />
</template>
