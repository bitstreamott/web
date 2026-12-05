<script setup lang="ts">
import { Activity, Ban, CalendarX, DatabaseZap, FileClock, ListRestart, RefreshCw, Unplug, Unlock, type LucideIcon } from '@lucide/vue'
import { useQuery } from '@tanstack/vue-query'
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { toast } from 'vue-sonner'
import { nodesApi, streamsApi } from '@/api/content'
import { toastError } from '@/api/errors'
import { inChunks, toolsApi, type Reauth } from '@/api/tools'
import { api } from '@/api/client'
import { linesApi } from '@/api/ops'
import type { StreamHealthSummary } from '@/api/types'
import PageHeader from '@/components/common/PageHeader.vue'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from '@/components/ui/card'
import { confirm } from '@/composables/useConfirm'
import { useFormat } from '@/composables/useFormat'
import { useAuthStore } from '@/stores/auth'
import FilterSelect from '@/pages/content/shared/FilterSelect.vue'
import SearchSelect from '@/pages/content/shared/SearchSelect.vue'
import StrongConfirm from './StrongConfirm.vue'

/** XC_VM quick_tools: one card per action, each with a plain description and a confirm. */
const { t } = useI18n()
const fmt = useFormat()
const auth = useAuthStore()
const nodes = useQuery({ queryKey: ['tools', 'nodes'], queryFn: () => nodesApi.all(), enabled: () => auth.can('nodes:read') })
const nodeOptions = computed(() => (nodes.data.value ?? []).map((n) => ({ value: String(n.id), label: n.name ?? String(n.id) })))

const busy = ref('')
async function simple(key: string, fn: () => Promise<string>, opts: { destructive?: boolean } = {}) {
  const ok = await confirm({ title: t(`tools.quick.${key}.confirm`), confirmText: t(`tools.quick.${key}.button`), destructive: opts.destructive })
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

const killAll = () => simple('killAll', async () => t('tools.quick.killed', { count: (await toolsApi.killConnections({ all: true })).killed }), { destructive: true })
const killOne = () =>
  simple('killOne', async () => {
    const r = lineId.value
      ? await api<{ killed: number }>(`/lines/${lineId.value}/kill`, { method: 'POST' })
      : await toolsApi.killConnections({ content_id: Number(streamId.value) })
    return t('tools.quick.killed', { count: r.killed })
  })
const restart = () =>
  simple('restart', async () => {
    const f = { node_id: restartNode.value ? Number(restartNode.value) : undefined }
    const ids = (await Promise.all((['live', 'radio', 'created'] as const).map((k) => toolsApi.match(k, f)))).flatMap((r) => r.ids)
    const r = await inChunks(ids, 50, (c) => streamsApi.bulk(c, 'restart'), () => {})
    return t('tools.quick.restarted', { ok: r.succeeded.length, failed: r.failed.length })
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
  icon: LucideIcon
  perm: string
  danger?: boolean
}
const tools = computed<Tool[]>(() =>
  (
    [
      { key: 'killAll', icon: Unplug, perm: 'connections:kill', danger: true },
      { key: 'killOne', icon: Unplug, perm: 'connections:kill' },
      { key: 'restart', icon: ListRestart, perm: 'streams:write' },
      { key: 'expired', icon: CalendarX, perm: 'lines:write', danger: true },
      { key: 'clearLogs', icon: FileClock, perm: 'logs:write', danger: true },
      { key: 'flush', icon: DatabaseZap, perm: 'settings:write' },
      { key: 'regenerate', icon: RefreshCw, perm: 'settings:write' },
      { key: 'unblock', icon: Unlock, perm: 'security:write', danger: true },
      { key: 'health', icon: Activity, perm: 'streams:read' },
    ] as Tool[]
  ).filter((x) => auth.can(x.perm)),
)
const inputCls =
  'h-10 w-full rounded-lg border border-input bg-card px-3 text-base outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 md:h-9 md:text-sm dark:bg-input/30'
</script>

<template>
  <PageHeader pinned :title="t('nav.quickTools')" :description="t('tools.quick.subtitle')" />
  <div class="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
    <Card v-for="tool in tools" :key="tool.key" class="flex flex-col">
      <CardHeader>
        <CardTitle class="flex items-center gap-2 text-base">
          <component :is="tool.icon" class="size-4" :class="tool.danger ? 'text-destructive' : 'text-muted-foreground'" aria-hidden="true" />
          {{ t(`tools.quick.${tool.key}.title`) }}
        </CardTitle>
        <CardDescription>{{ t(`tools.quick.${tool.key}.body`) }}</CardDescription>
      </CardHeader>
      <CardContent class="flex flex-1 flex-col gap-2">
        <template v-if="tool.key === 'killOne'">
          <div class="flex flex-col gap-1 text-sm"><span id="qt-line">{{ t('tools.quick.lineId') }}</span><SearchSelect v-model="lineId" cache-key="qt-line" :fetch="findLine" described-by="qt-line" clearable @pick="streamId = null" /></div>
          <div class="flex flex-col gap-1 text-sm"><span id="qt-stream">{{ t('tools.quick.streamId') }}</span><SearchSelect v-model="streamId" cache-key="qt-stream" :fetch="findStream" described-by="qt-stream" clearable @pick="lineId = null" /></div>
        </template>
        <FilterSelect v-else-if="tool.key === 'restart'" v-model="restartNode" :label="t('tools.common.node')" :options="nodeOptions" />
        <label v-else-if="tool.key === 'clearLogs'" class="flex flex-col gap-1 text-sm">
          {{ t('tools.quick.days') }}<input v-model.number="logDays" type="number" min="1" max="3650" :class="inputCls" />
        </label>
        <dl v-else-if="tool.key === 'health' && health" class="grid grid-cols-2 gap-1 text-sm" aria-live="polite">
          <dt class="font-medium">{{ t('tools.quick.total') }}</dt>
          <dd class="text-right font-medium tabular">{{ fmt.number(health.total) }}</dd>
          <template v-for="(n, s) in health.states" :key="s">
            <dt class="text-muted-foreground">{{ t(`tools.quick.state.${s}`) }}</dt>
            <dd class="text-right tabular">{{ fmt.number(n) }}</dd>
          </template>
        </dl>
      </CardContent>
      <CardFooter class="flex flex-wrap gap-2">
        <Button v-if="tool.key === 'killAll'" variant="outline" class="text-destructive" :disabled="!!busy" @click="killAll">{{ t('tools.quick.killAll.button') }}</Button>
        <Button v-else-if="tool.key === 'killOne'" variant="outline" :disabled="!!busy || (!lineId && !streamId)" @click="killOne">{{ t('tools.quick.killOne.button') }}</Button>
        <Button v-else-if="tool.key === 'restart'" variant="outline" :disabled="!!busy" @click="restart">{{ t('tools.quick.restart.button') }}</Button>
        <template v-else-if="tool.key === 'expired'">
          <Button variant="outline" :disabled="!!busy" @click="expired('disable')">{{ t('tools.quick.expiredDisable.button') }}</Button>
          <Button variant="outline" class="text-destructive" :disabled="!!busy" @click="expired('delete')">{{ t('tools.quick.expiredDelete.button') }}</Button>
        </template>
        <Button v-else-if="tool.key === 'clearLogs'" variant="outline" class="text-destructive" :disabled="!!busy || !logDays" @click="clearLogs">{{ t('tools.quick.clearLogs.button') }}</Button>
        <Button v-else-if="tool.key === 'flush'" variant="outline" :disabled="!!busy" @click="flush(['all'], 'flush')">{{ t('tools.quick.flush.button') }}</Button>
        <template v-else-if="tool.key === 'regenerate'">
          <Button variant="outline" :disabled="!!busy" @click="flush(['playlists'], 'playlists')">{{ t('tools.quick.playlists.button') }}</Button>
          <Button variant="outline" :disabled="!!busy" @click="flush(['epg'], 'epg')">{{ t('tools.quick.epg.button') }}</Button>
        </template>
        <Button v-else-if="tool.key === 'unblock'" variant="outline" class="text-destructive" :disabled="!!busy" @click="unblock"><Ban /> {{ t('tools.quick.unblock.button') }}</Button>
        <Button v-else-if="tool.key === 'health'" variant="outline" :disabled="!!busy" @click="checkHealth">{{ t('tools.quick.health.button') }}</Button>
      </CardFooter>
    </Card>
  </div>
  <StrongConfirm
    v-model:open="strongOpen"
    :title="strong ? t(`tools.quick.${strong.key}.confirm`) : ''"
    :word="strong?.word"
    :reauth="strong?.reauth"
    :confirm-text="strong ? t(`tools.quick.${strong.key}.button`) : ''"
    :run="runStrong"
  />
</template>
