<script setup lang="ts">
import { CircleCheck, LoaderCircle, Trash2, TriangleAlert } from '@lucide/vue'
import { useQuery, useQueryClient } from '@tanstack/vue-query'
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute, useRouter } from 'vue-router'
import { toolsApi } from '@/api/tools'
import type { ToolsItemType, ToolsJob } from '@/api/types'
import PageHeader from '@/components/common/PageHeader.vue'
import ResponsiveDialog from '@/components/common/ResponsiveDialog.vue'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Progress } from '@/components/ui/progress'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { useFormat } from '@/composables/useFormat'
import { useAuthStore } from '@/stores/auth'
import ItemPicker from './ItemPicker.vue'
import StrongConfirm from './StrongConfirm.vue'

/** XC_VM mass_delete: one tab per type, delete the selection or everything, behind the strong confirm. */
const { t } = useI18n()
const fmt = useFormat()
const auth = useAuthStore()
const route = useRoute()
const router = useRouter()
const qc = useQueryClient()

const scopeOf: Record<ToolsItemType, string> = {
  live: 'streams:write', created: 'streams:write', radio: 'streams:write', movie: 'vod:write', series: 'vod:write',
  episode: 'vod:write', category: 'catalog:write', bouquet: 'catalog:write', epg_source: 'epg:write', line: 'lines:write',
  reseller: 'users:write',
}
const tabs = computed(() => (Object.keys(scopeOf) as ToolsItemType[]).filter((k) => auth.can(scopeOf[k])))
const type = computed<ToolsItemType>({
  get: () => (tabs.value.includes(route.query.type as ToolsItemType) ? (route.query.type as ToolsItemType) : (tabs.value[0] ?? 'live')),
  set: (v) => void router.replace({ query: { type: v } }),
})
const selected = ref<number[]>([])

// The dialog: what will go, then the job.
const target = ref<{ type: ToolsItemType; ids?: number[]; all?: boolean } | null>(null)
const confirmOpen = computed({ get: () => target.value !== null, set: (v) => !v && (target.value = null) })
const backup = ref(true)
const preview = useQuery({
  queryKey: ['tools', 'preview', target],
  queryFn: () => toolsApi.deletePreview(target.value!),
  enabled: () => target.value !== null,
  gcTime: 0,
  staleTime: 0,
})
const cascades = computed(() => Object.entries(preview.data.value?.cascades ?? {}).filter(([, n]) => n > 0))
const canBackup = computed(() => preview.data.value?.backup_available ?? false)

function ask(all: boolean) {
  backup.value = true
  target.value = all ? { type: type.value, all: true } : { type: type.value, ids: [...selected.value] }
}

const job = ref<ToolsJob | null>(null)
const jobOpen = computed({ get: () => job.value !== null, set: (v) => !v && job.value?.state !== 'running' && (job.value = null) })
const poll = useQuery({
  queryKey: ['tools', 'job', () => job.value?.id],
  queryFn: () => toolsApi.job(job.value!.id),
  enabled: () => job.value?.state === 'running',
  refetchInterval: 1000,
  gcTime: 0,
})
const live = computed(() => (job.value?.state === 'running' ? (poll.data.value ?? job.value) : job.value))
const done = live
watch(live, (j) => {
  if (!j || j.state === 'running' || job.value?.state !== 'running') return
  job.value = j
  selected.value = []
  void qc.invalidateQueries({ queryKey: ['tools', 'items'] })
})

async function run(a: { password: string; totp_code?: string }) {
  const p = preview.data.value!
  const j = await toolsApi.massDelete({ ...target.value!, ...a, confirm: p.confirm_word, backup: backup.value && canBackup.value })
  target.value = null
  job.value = j
}
const pct = (j: ToolsJob) => (j.total ? Math.round((j.done / j.total) * 100) : 0)
</script>

<template>
  <PageHeader pinned :title="t('nav.massDelete')" :description="t('tools.delete.subtitle')" />
  <Tabs :model-value="type" @update:model-value="(v) => (type = v as ToolsItemType)">
    <TabsList class="mb-4 h-10 w-full justify-start overflow-x-auto overflow-y-hidden sm:w-auto">
      <TabsTrigger v-for="k in tabs" :key="k" :value="k" class="px-3">{{ t(`tools.types.${k}`) }}</TabsTrigger>
    </TabsList>
  </Tabs>
  <ItemPicker v-model:selected="selected" :type="type">
    <template #bulk>
      <Button size="sm" class="bg-destructive text-white hover:bg-destructive/90" @click="ask(false)"><Trash2 /> {{ t('tools.delete.selected') }}</Button>
    </template>
  </ItemPicker>
  <div class="mt-8 flex flex-col gap-3 rounded-lg border border-destructive/40 p-4 sm:flex-row sm:items-center sm:justify-between">
    <p class="text-sm text-muted-foreground">{{ t('tools.delete.allHint', { type: t(`tools.types.${type}`) }) }}</p>
    <Button class="bg-destructive text-white hover:bg-destructive/90" @click="ask(true)"><Trash2 /> {{ t('tools.delete.all', { type: t(`tools.types.${type}`) }) }}</Button>
  </div>

  <StrongConfirm
    v-model:open="confirmOpen"
    :title="target?.all ? t('tools.delete.titleAll', { type: t(`tools.types.${type}`) }) : t('tools.delete.title')"
    :word="preview.data.value?.confirm_word"
    reauth
    :blocked="!preview.data.value || preview.data.value.count === 0"
    :confirm-text="t('tools.delete.confirm', { count: preview.data.value?.count ?? 0 }, preview.data.value?.count ?? 0)"
    :run="run"
  >
    <p v-if="preview.isPending.value" class="flex items-center gap-2 text-sm text-muted-foreground"><LoaderCircle class="size-4 animate-spin" /> {{ t('tools.delete.counting') }}</p>
    <template v-else-if="preview.data.value">
      <p class="text-base font-medium">
        {{ t('tools.delete.willDelete', { count: fmt.number(preview.data.value.count), type: t(`tools.types.${type}`) }, preview.data.value.count) }}
      </p>
      <div v-if="cascades.length" class="flex flex-col gap-1">
        <p class="text-sm font-medium">{{ t('tools.delete.alsoGoes') }}</p>
        <ul class="list-disc pl-5 text-sm text-muted-foreground">
          <li v-for="[k, n] in cascades" :key="k">{{ t(`tools.cascade.${k}`, { count: fmt.number(n) }, n) }}</li>
        </ul>
      </div>
      <p v-if="type === 'reseller'" class="text-sm text-muted-foreground">{{ t('tools.delete.resellerNote') }}</p>
      <label class="flex items-start gap-2 text-sm">
        <Checkbox :model-value="backup && canBackup" :disabled="!canBackup" class="mt-0.5" @update:model-value="(v) => (backup = v === true)" />
        <span>
          <span class="font-medium">{{ t('tools.delete.backup') }}</span><br />
          <span class="text-muted-foreground">{{ canBackup ? t('tools.delete.backupHint') : t('tools.delete.backupNone') }}</span>
        </span>
      </label>
    </template>
  </StrongConfirm>

  <ResponsiveDialog v-model:open="jobOpen" :title="t('tools.delete.progressTitle')">
    <div v-if="done" class="flex flex-col gap-3 pb-2">
      <p class="flex items-center gap-2 text-sm">
        <LoaderCircle v-if="done.state === 'running'" class="size-4 animate-spin" />
        <CircleCheck v-else-if="done.state === 'done'" class="size-4 text-success" />
        <TriangleAlert v-else class="size-4 text-destructive" />
        {{ t(`tools.delete.stage.${done.state === 'failed' ? 'failed' : done.stage}`) }}
      </p>
      <Progress :model-value="pct(done)" :aria-label="t('tools.delete.progressTitle')" />
      <p class="text-sm text-muted-foreground tabular">{{ t('tools.delete.progress', { done: fmt.number(done.deleted), total: fmt.number(done.total) }) }}</p>
      <p v-if="done.error" role="alert" class="rounded-lg bg-destructive/10 px-3 py-2.5 text-sm text-destructive">{{ t(`tools.delete.error.${done.error === 'backup_failed' ? 'backup' : 'other'}`) }}</p>
      <div v-if="done.skipped.length" class="flex flex-col gap-1">
        <p class="text-sm font-medium">{{ t('tools.delete.skipped', { count: done.skipped.length }, done.skipped.length) }}</p>
        <ul class="max-h-40 list-disc overflow-y-auto pl-5 text-sm text-muted-foreground">
          <li v-for="s in done.skipped" :key="s.id">#{{ s.id }}: {{ s.message }}</li>
        </ul>
      </div>
    </div>
    <template #footer>
      <Button size="lg" :disabled="done?.state === 'running'" @click="job = null">{{ t('tools.common.close') }}</Button>
    </template>
  </ResponsiveDialog>
</template>
