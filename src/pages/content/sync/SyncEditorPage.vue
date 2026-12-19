<script setup lang="ts">
import { ArrowLeft, LoaderCircle, Plus, RefreshCw, Search, Trash2, X } from '@lucide/vue'
import { useMutation, useQuery, useQueryClient } from '@tanstack/vue-query'
import { computed, reactive, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { RouterLink, useRoute, useRouter } from 'vue-router'
import { toast } from 'vue-sonner'
import { ApiError } from '@/api/client'
import { syncApi } from '@/api/content'
import { errorMessage } from '@/api/errors'
import type { CategoryKind, StreamMode, SyncSource, SyncSourceInput } from '@/api/types'
import PageHeader from '@/components/common/PageHeader.vue'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Switch } from '@/components/ui/switch'
import { useFormat } from '@/composables/useFormat'
import { useBouquets, useNodes, useSourceAccounts } from '../shared/lib'

/** Create or edit one sync source. Categories are read from the source on demand. */
const { t } = useI18n()
const fmt = useFormat()
const route = useRoute()
const router = useRouter()
const qc = useQueryClient()
const id = computed(() => (route.params.id === 'new' ? null : Number(route.params.id)))

const KINDS: CategoryKind[] = ['live', 'movie', 'series', 'radio']
const MODES: StreamMode[] = ['ffmpeg', 'llod_ffmpeg', 'llod', 'direct']
const form = reactive({
  name: '',
  url: '',
  enabled: true,
  kinds: ['live'] as CategoryKind[],
  allGroups: true,
  groups: [] as string[],
  times: ['06:00'] as string[],
  mode: 'ffmpeg',
  direct_source: false,
  node_ids: [] as number[],
  bouquet_ids: [] as number[],
  account_id: 'none',
  xtream_multi: false,
  balance_interval_min: 60,
  accounts: [] as { username: string; password: string }[],
})
const originalUrl = ref('')
const current = ref<SyncSource | null>(null)

const sources = useQuery({ queryKey: ['sync', 'sources'], queryFn: syncApi.list, enabled: computed(() => id.value !== null) })
watch(
  () => sources.data.value,
  (list) => {
    const s = list?.find((x) => x.id === id.value)
    if (!s) return
    Object.assign(form, {
      name: s.name,
      url: s.url,
      enabled: s.enabled,
      kinds: [...s.kinds],
      allGroups: !s.groups.length,
      groups: [...s.groups],
      times: [...s.times],
      mode: s.mode,
      direct_source: s.direct_source,
      node_ids: [...s.node_ids],
      bouquet_ids: [...s.bouquet_ids],
      account_id: s.account_id ? String(s.account_id) : 'none',
      xtream_multi: s.xtream_multi,
      balance_interval_min: s.balance_interval_min,
      accounts: s.accounts.map((a) => ({ username: a.username, password: a.password })),
    })
    originalUrl.value = s.url
    current.value = s
  },
  { immediate: true },
)

const nodes = useNodes()
const bouquets = useBouquets()
const accounts = useSourceAccounts()
const servers = computed(() => (nodes.data.value ?? []).filter((n) => n.role !== 'proxy'))
const hasChannels = computed(() => form.kinds.includes('live') || form.kinds.includes('radio'))
const hasVod = computed(() => form.kinds.includes('movie') || form.kinds.includes('series'))

function toggle<T>(list: T[], v: T, on: boolean) {
  const i = list.indexOf(v)
  if (on && i < 0) list.push(v)
  if (!on && i >= 0) list.splice(i, 1)
}

// Times: one input, added to a sorted list.
const newTime = ref('')
function addTime() {
  if (/^\d\d:\d\d$/.test(newTime.value) && !form.times.includes(newTime.value)) form.times = [...form.times, newTime.value].sort()
  newTime.value = ''
}

// Categories of the source, per kind.
const offered = ref<Record<string, string[]> | null>(null)
const groupFilter = ref('')
const loadGroups = useMutation({
  mutationFn: () => syncApi.groups(form.url.trim(), form.kinds),
  onSuccess: (g) => {
    offered.value = g
    if (!form.allGroups) return
    form.groups = []
  },
})
const shown = (kind: string) => (offered.value?.[kind] ?? []).filter((g) => g.toLowerCase().includes(groupFilter.value.toLowerCase()))

const urlOk = computed(() => /^https?:\/\/\S+$/i.test(form.url.trim()))
// Xtream panel link: get.php?username=..&password=.. or /playlist/user/pass/.
const isXtream = computed(() => urlOk.value && (/\/get\.php\?(?=.*username=[^&]+)(?=.*password=[^&]+)/i.test(form.url) || /\/playlist\/[^/]+\/[^/]+/.test(form.url)))

// Several accounts: state of the last check, by username.
const status = computed(() => new Map((current.value?.accounts ?? []).map((a) => [a.username, a])))
function addAccount() {
  form.accounts.push({ username: '', password: '' })
}
const checkNow = useMutation({
  mutationFn: () => syncApi.balance(id.value as number),
  onSuccess: () => {
    toast.success(t('content.sync.multi.queued'))
    // The check runs on the leader within about 20 seconds.
    setTimeout(() => void qc.invalidateQueries({ queryKey: ['sync'] }), 25000)
  },
})
const error = ref('')
const save = useMutation({
  mutationFn: () => {
    const body: SyncSourceInput = {
      name: form.name.trim(),
      url: form.url.trim(),
      enabled: form.enabled,
      kinds: form.kinds,
      groups: form.allGroups ? [] : form.groups,
      times: form.times,
      mode: form.mode as SyncSourceInput['mode'],
      direct_source: form.direct_source,
      node_ids: form.node_ids,
      bouquet_ids: form.bouquet_ids,
      account_id: form.account_id === 'none' ? null : Number(form.account_id),
      xtream_multi: form.xtream_multi,
      balance_interval_min: form.balance_interval_min,
      accounts: form.accounts.map((a) => ({ username: a.username.trim(), password: a.password.trim() })),
    }
    return id.value ? syncApi.update(id.value, body) : syncApi.create(body)
  },
  meta: { silent: true },
  onSuccess: (s) => {
    toast.success(t('content.sync.saved', { name: s.name }))
    void qc.invalidateQueries({ queryKey: ['sync'] })
    void router.push('/sync')
  },
  onError: (e) => {
    const name = e instanceof ApiError && e.code === 'sync_kind_taken' ? (e.details as { name?: string } | null)?.name : undefined
    error.value = name ? t('content.sync.kindTaken', { name }) : errorMessage(e)
  },
})
function submit() {
  error.value = ''
  if (!form.name.trim()) error.value = t('content.sync.needName')
  else if (!urlOk.value) error.value = t('content.import.badUrl')
  else if (!form.kinds.length) error.value = t('content.import.pickKind')
  else if (!form.allGroups && !form.groups.length) error.value = t('content.sync.needGroups')
  else if (form.xtream_multi && !isXtream.value) error.value = t('content.sync.multi.needXtream')
  else if (form.xtream_multi && form.accounts.some((a) => !a.username.trim() || !a.password.trim())) error.value = t('content.sync.multi.needCreds')
  else if (form.xtream_multi && new Set(form.accounts.map((a) => a.username.trim())).size !== form.accounts.length) error.value = t('content.sync.multi.dupUser')
  else if (form.xtream_multi && !(form.balance_interval_min >= 5 && form.balance_interval_min <= 1440)) error.value = t('content.sync.multi.badInterval')
  else save.mutate()
}
</script>

<template>
  <RouterLink to="/sync" class="mb-3 inline-flex items-center gap-1.5 rounded-md text-sm text-muted-foreground hover:text-foreground"><ArrowLeft class="size-4" aria-hidden="true" /> {{ t('nav.sync') }}</RouterLink>
  <PageHeader :title="id ? t('content.sync.editTitle') : t('content.sync.add')" :description="t('content.sync.formHint')" />

  <form class="flex max-w-3xl flex-col gap-6" @submit.prevent="submit">
    <section class="flex flex-col gap-4 rounded-xl border bg-card p-4 sm:p-6">
      <div class="flex flex-col gap-1.5">
        <label for="sync-name" class="text-sm font-medium">{{ t('content.fields.name') }}</label>
        <Input id="sync-name" v-model="form.name" maxlength="128" class="h-11 md:h-9" />
      </div>
      <div class="flex flex-col gap-1.5">
        <label for="sync-url" class="text-sm font-medium">{{ t('content.sync.url') }}</label>
        <Input id="sync-url" v-model="form.url" inputmode="url" autocapitalize="off" spellcheck="false" :placeholder="t('content.ph.m3u')" class="h-11 font-mono md:h-9" />
        <p class="text-[13px] text-muted-foreground">{{ t('content.sync.urlHint') }}</p>
        <p v-if="id && originalUrl && form.url.trim() !== originalUrl" class="text-[13px] text-warning-foreground">{{ t('content.sync.urlChange') }}</p>
      </div>
      <fieldset class="flex flex-col gap-1.5">
        <legend class="mb-1.5 text-sm font-medium">{{ t('content.sync.kinds') }}</legend>
        <div class="flex flex-wrap gap-x-5">
          <label v-for="k in KINDS" :key="k" class="flex min-h-10 items-center gap-2 text-sm">
            <Checkbox :model-value="form.kinds.includes(k)" @update:model-value="(v) => toggle(form.kinds, k, v === true)" /> {{ t(`content.kinds.${k}`) }}
          </label>
        </div>
        <p class="text-[13px] text-muted-foreground">{{ t('content.sync.kindsHint') }}</p>
      </fieldset>
      <label class="flex items-start justify-between gap-4">
        <span><span class="block text-sm font-medium">{{ t('content.sync.enabled') }}</span><span class="block text-[13px] text-muted-foreground">{{ t('content.sync.enabledHint') }}</span></span>
        <Switch v-model="form.enabled" />
      </label>
    </section>

    <section v-if="isXtream || form.xtream_multi" class="flex flex-col gap-4 rounded-xl border bg-card p-4 sm:p-6" aria-labelledby="sync-multi">
      <label class="flex items-start justify-between gap-4">
        <span><span id="sync-multi" class="block text-sm font-medium">{{ t('content.sync.multi.label') }}</span><span class="block text-[13px] text-muted-foreground">{{ t('content.sync.multi.hint') }}</span></span>
        <Switch v-model="form.xtream_multi" />
      </label>
      <template v-if="form.xtream_multi">
        <div class="flex flex-col gap-1.5">
          <label for="sync-interval" class="text-sm font-medium">{{ t('content.sync.multi.interval') }}</label>
          <Input id="sync-interval" v-model.number="form.balance_interval_min" type="number" min="5" max="1440" class="h-11 w-32 md:h-9" />
          <p class="text-[13px] text-muted-foreground">{{ t('content.sync.multi.intervalHint') }}</p>
        </div>
        <div class="flex flex-col gap-2">
          <span class="text-sm font-medium">{{ t('content.sync.multi.accounts') }}</span>
          <p class="text-[13px] text-muted-foreground">{{ t('content.sync.multi.accountsHint') }}</p>
          <div v-for="(a, i) in form.accounts" :key="i" class="flex flex-col gap-2 rounded-lg border p-3">
            <div class="flex flex-wrap items-center gap-2">
              <Input v-model="a.username" :aria-label="t('content.sync.multi.username')" :placeholder="t('content.sync.multi.username')" autocapitalize="off" spellcheck="false" class="h-9 w-44 font-mono" />
              <Input v-model="a.password" :aria-label="t('content.sync.multi.password')" :placeholder="t('content.sync.multi.password')" autocapitalize="off" spellcheck="false" class="h-9 w-44 font-mono" />
              <Button type="button" variant="ghost" size="icon" :aria-label="t('content.sync.multi.remove', { name: a.username })" @click="form.accounts.splice(i, 1)"><Trash2 /></Button>
            </div>
            <dl v-if="status.get(a.username)" class="grid grid-cols-2 gap-x-4 gap-y-1 text-[13px] sm:grid-cols-3">
              <div><dt class="text-muted-foreground">{{ t('content.sync.multi.status') }}</dt><dd :class="status.get(a.username)?.status === 'failed' ? 'text-destructive' : ''">{{ t(`content.sync.multi.state.${status.get(a.username)?.status}`) }}</dd></div>
              <div><dt class="text-muted-foreground">{{ t('content.sync.multi.expires') }}</dt><dd>{{ status.get(a.username)?.exp_date ? fmt.date(status.get(a.username)?.exp_date as string) : t('content.sync.multi.noExpiry') }}</dd></div>
              <div><dt class="text-muted-foreground">{{ t('content.sync.multi.connections') }}</dt><dd class="tabular-nums">{{ status.get(a.username)?.active_cons ?? '?' }} / {{ status.get(a.username)?.max_connections === 0 ? '∞' : (status.get(a.username)?.max_connections ?? '?') }}</dd></div>
              <div><dt class="text-muted-foreground">{{ t('content.sync.multi.items') }}</dt><dd class="tabular-nums">{{ fmt.number(status.get(a.username)?.items ?? 0) }}</dd></div>
              <div><dt class="text-muted-foreground">{{ t('content.sync.multi.checked') }}</dt><dd>{{ status.get(a.username)?.checked_at ? fmt.dateTime(status.get(a.username)?.checked_at as string) : t('content.sync.multi.notChecked') }}</dd></div>
              <div v-if="status.get(a.username)?.error"><dt class="text-muted-foreground">{{ t('content.sync.multi.lastError') }}</dt><dd class="text-destructive">{{ t(`content.sync.multi.error.${status.get(a.username)?.error}`) }}<template v-if="status.get(a.username)?.failed_at"> ({{ t('content.sync.multi.since', { when: fmt.dateTime(status.get(a.username)?.failed_at as string) }) }})</template></dd></div>
            </dl>
          </div>
          <div class="flex flex-wrap items-center gap-2">
            <Button type="button" variant="outline" size="sm" :disabled="form.accounts.length >= 100" @click="addAccount"><Plus /> {{ t('content.sync.multi.addAccount') }}</Button>
            <Button v-if="id && current?.xtream_multi" type="button" variant="outline" size="sm" :disabled="checkNow.isPending.value" @click="checkNow.mutate()">
              <LoaderCircle v-if="checkNow.isPending.value" class="animate-spin" /><RefreshCw v-else /> {{ t('content.sync.multi.checkNow') }}
            </Button>
          </div>
          <p v-if="current?.last_balance" class="text-[13px] text-muted-foreground">
            {{ t('content.sync.multi.lastCheck', { when: fmt.dateTime(current.last_balance.at), working: current.last_balance.working, total: current.last_balance.accounts, moved: current.last_balance.moved }) }}
          </p>
          <ul v-if="current?.last_balance?.moves.length" class="max-h-48 overflow-y-auto rounded-lg border p-2 text-[13px]">
            <li v-for="m in current.last_balance.moves" :key="`${m.kind}${m.id}`">
              {{ t('content.sync.multi.move', { kind: t(`content.sync.multi.kind.${m.kind}`), id: m.id, from: m.from || '?', to: m.to, reason: t(`content.sync.multi.reason.${m.reason}`) }) }}
            </li>
          </ul>
        </div>
      </template>
    </section>

    <section class="flex flex-col gap-4 rounded-xl border bg-card p-4 sm:p-6" aria-labelledby="sync-cats">
      <div class="flex flex-wrap items-center justify-between gap-3">
        <h2 id="sync-cats" class="text-base font-semibold">{{ t('content.sync.groups') }}</h2>
        <label class="flex items-center gap-2 text-sm">
          <Switch v-model="form.allGroups" /> {{ t('content.sync.allGroupsSwitch') }}
        </label>
      </div>
      <p class="text-[13px] text-muted-foreground">{{ form.allGroups ? t('content.sync.allGroupsHint') : t('content.sync.someGroupsHint') }}</p>
      <template v-if="!form.allGroups">
        <div class="flex flex-wrap items-center gap-2">
          <Button type="button" variant="outline" :disabled="!urlOk || !form.kinds.length || loadGroups.isPending.value" @click="loadGroups.mutate()">
            <LoaderCircle v-if="loadGroups.isPending.value" class="animate-spin" /> {{ offered ? t('content.sync.reloadGroups') : t('content.sync.loadGroups') }}
          </Button>
          <span class="text-[13px] text-muted-foreground">{{ t('content.sync.picked', { n: form.groups.length }) }}</span>
        </div>
        <div v-if="offered" class="flex flex-col gap-3">
          <div class="relative max-w-xs">
            <Search class="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
            <Input v-model="groupFilter" :placeholder="t('table.search')" class="h-9 pl-8" />
          </div>
          <div v-for="k in form.kinds" :key="k" class="flex flex-col gap-1">
            <div class="flex items-center justify-between gap-2">
              <span class="text-sm font-medium">{{ t(`content.kinds.${k}`) }} ({{ offered[k]?.length ?? 0 }})</span>
              <span class="flex gap-2 text-[13px]">
                <button type="button" class="text-primary hover:underline" @click="shown(k).forEach((g) => toggle(form.groups, g, true))">{{ t('content.sync.pickAll') }}</button>
                <button type="button" class="text-muted-foreground hover:underline" @click="shown(k).forEach((g) => toggle(form.groups, g, false))">{{ t('content.sync.pickNone') }}</button>
              </span>
            </div>
            <div class="grid max-h-64 grid-cols-1 gap-x-4 overflow-y-auto rounded-lg border p-2 sm:grid-cols-2">
              <label v-for="g in shown(k)" :key="g" class="flex min-h-9 items-center gap-2 text-sm">
                <Checkbox :model-value="form.groups.includes(g)" @update:model-value="(v) => toggle(form.groups, g, v === true)" />
                <span class="truncate">{{ g }}</span>
              </label>
              <p v-if="!shown(k).length" class="p-2 text-[13px] text-muted-foreground">{{ t('content.sync.noGroups') }}</p>
            </div>
          </div>
        </div>
        <div v-else-if="form.groups.length" class="flex flex-wrap gap-1.5">
          <span v-for="g in form.groups" :key="g" class="inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[13px]">
            {{ g }}
            <button type="button" :aria-label="t('content.sync.removeGroup', { name: g })" @click="toggle(form.groups, g, false)"><X class="size-3" /></button>
          </span>
        </div>
      </template>
    </section>

    <section class="flex flex-col gap-4 rounded-xl border bg-card p-4 sm:p-6" aria-labelledby="sync-when">
      <h2 id="sync-when" class="text-base font-semibold">{{ t('content.sync.times') }}</h2>
      <p class="text-[13px] text-muted-foreground">{{ t('content.sync.timesHint') }}</p>
      <div class="flex flex-wrap items-center gap-2">
        <span v-for="tm in form.times" :key="tm" class="inline-flex items-center gap-1 rounded-md border bg-muted/40 px-2 py-1 font-mono text-sm tabular-nums">
          {{ tm }}
          <button type="button" :aria-label="t('content.sync.removeTime', { time: tm })" @click="form.times = form.times.filter((x) => x !== tm)"><X class="size-3.5" /></button>
        </span>
        <Input v-model="newTime" type="time" class="h-9 w-32" :aria-label="t('content.sync.newTime')" @keydown.enter.prevent="addTime" />
        <Button type="button" variant="outline" size="sm" :disabled="!newTime" @click="addTime"><Plus /> {{ t('content.sync.addTime') }}</Button>
      </div>
    </section>

    <section class="flex flex-col gap-5 rounded-xl border bg-card p-4 sm:p-6" aria-labelledby="sync-how">
      <h2 id="sync-how" class="text-base font-semibold">{{ t('content.sync.how') }}</h2>
      <div v-if="hasChannels" class="flex flex-col gap-1.5 sm:max-w-sm">
        <span id="sync-mode" class="text-sm font-medium">{{ t('content.fields.mode') }}</span>
        <Select v-model="form.mode">
          <SelectTrigger class="h-11 w-full md:h-9" aria-labelledby="sync-mode"><SelectValue /></SelectTrigger>
          <SelectContent><SelectItem v-for="m in MODES" :key="m" :value="m">{{ t(`content.mode.${m}.name`) }}</SelectItem></SelectContent>
        </Select>
        <p class="text-[13px] text-muted-foreground">{{ t(`content.mode.${form.mode}.hint`) }}</p>
      </div>
      <label v-if="hasVod" class="flex items-start justify-between gap-4">
        <span><span class="block text-sm font-medium">{{ t('content.sync.directSource') }}</span><span class="block text-[13px] text-muted-foreground">{{ t('content.sync.directSourceHint') }}</span></span>
        <Switch v-model="form.direct_source" />
      </label>
      <div class="grid grid-cols-1 gap-5 sm:grid-cols-2">
        <fieldset v-if="servers.length">
          <legend class="mb-1.5 text-sm font-medium">{{ hasChannels ? t('content.import.nodes') : t('content.import.nodesVod') }}</legend>
          <label v-for="n in servers" :key="n.id" class="flex min-h-10 items-center gap-2 text-sm">
            <Checkbox :model-value="form.node_ids.includes(n.id)" @update:model-value="(v) => toggle(form.node_ids, n.id, v === true)" /> {{ n.name || n.hostname }}
          </label>
        </fieldset>
        <fieldset v-if="bouquets.data.value?.length">
          <legend class="mb-1.5 text-sm font-medium">{{ t('content.import.bouquets') }}</legend>
          <label v-for="b in bouquets.data.value" :key="b.id" class="flex min-h-10 items-center gap-2 text-sm">
            <Checkbox :model-value="form.bouquet_ids.includes(b.id)" @update:model-value="(v) => toggle(form.bouquet_ids, b.id, v === true)" /> {{ b.name }}
          </label>
        </fieldset>
      </div>
      <div v-if="accounts.data.value?.length" class="flex flex-col gap-1.5 sm:max-w-sm">
        <span id="sync-account" class="text-sm font-medium">{{ t('content.sources.account') }}</span>
        <Select v-model="form.account_id">
          <SelectTrigger class="h-11 w-full md:h-9" aria-labelledby="sync-account"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="none">{{ t('content.sources.noAccount') }}</SelectItem>
            <SelectItem v-for="a in accounts.data.value" :key="a.id" :value="String(a.id)">{{ a.name }}</SelectItem>
          </SelectContent>
        </Select>
      </div>
    </section>

    <p class="rounded-lg border bg-muted/40 p-3 text-[13px] text-muted-foreground">{{ t('content.sync.rules') }}</p>
    <p v-if="error" class="text-sm text-destructive" role="alert">{{ error }}</p>
    <div class="flex justify-end gap-2">
      <Button type="button" variant="outline" size="lg" @click="router.push('/sync')">{{ t('common.cancel') }}</Button>
      <Button type="submit" size="lg" :disabled="save.isPending.value"><LoaderCircle v-if="save.isPending.value" class="animate-spin" /> {{ t('content.sync.save') }}</Button>
    </div>
  </form>
</template>
