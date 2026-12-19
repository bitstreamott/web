<script setup lang="ts">
import { CircleCheck, CircleAlert, ListPlus, RefreshCw, Sparkles, Stethoscope, Trash2, Wand2 } from '@lucide/vue'
import { useQuery, useQueryClient } from '@tanstack/vue-query'
import { computed, reactive, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { RouterLink } from 'vue-router'
import { toast } from 'vue-sonner'
import { createdChannelsApi } from '@/api/content'
import { errorMessage } from '@/api/errors'
import type { AiChannelItem, AiChannelPlan, AiChannelRevision, CreatedChannel, CreatedChannelCheck, CreatedChannelCreate } from '@/api/types'
import PageHeader from '@/components/common/PageHeader.vue'
import ResponsiveDialog from '@/components/common/ResponsiveDialog.vue'
import SkeletonTable from '@/components/common/skeletons/SkeletonTable.vue'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from '@/components/ui/card'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import { Switch } from '@/components/ui/switch'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Textarea } from '@/components/ui/textarea'
import { confirm } from '@/composables/useConfirm'
import { useFormat } from '@/composables/useFormat'
import { inputCls } from '@/pages/modules/words'
import { QK, useCategories, useNodes } from '../shared/lib'

/**
 * 24/7 channels with AI. The AI only reads the catalog through fixed server searches and
 * answers with a proposal; this page saves what the admin keeps through the normal
 * 24/7 channel API (create, update, delete).
 */
const { t } = useI18n()
const fmt = useFormat()
const qc = useQueryClient()
const tab = ref('create')
const toItems = (items: AiChannelItem[]) => items.map((i) => ({ movie_id: i.movie_id, episode_id: i.episode_id }))
const refOf = (i: AiChannelItem) => (i.movie_id != null ? `m${i.movie_id}` : `e${i.episode_id}`)

// ---------- create ----------
const text = ref('')
const requests = computed(() =>
  text.value
    .split('\n')
    .map((s) => s.trim())
    .filter(Boolean),
)
const quick = reactive({ category: '', shuffle: false, onDemand: false, nodes: [] as number[] })
const categories = useCategories('live')
const nodes = useNodes()
type Row = AiChannelPlan['channels'][number] & { keep: boolean }
const plan = ref<Row[]>([])
const planning = ref(false)
async function runPlan() {
  planning.value = true
  try {
    const r = await createdChannelsApi.aiPlan(requests.value.slice(0, 20))
    plan.value = r.channels.map((c) => ({ ...c, keep: c.items.length > 0 }))
  } catch (e) {
    toast.error(errorMessage(e))
  } finally {
    planning.value = false
  }
}
const chosen = computed(() => plan.value.filter((c) => c.keep && c.items.length > 0 && c.name.trim()))
const creating = ref(false)
async function createAll() {
  creating.value = true
  let ok = 0
  for (const c of chosen.value) {
    // on_demand is always sent: the quick setting decides it for every channel of the batch.
    const body: CreatedChannelCreate = {
      name: c.name.trim(),
      category_id: quick.category ? Number(quick.category) : null,
      shuffle: quick.shuffle,
      on_demand: quick.onDemand,
      enabled: true,
      node_ids: quick.nodes,
      items: toItems(c.items),
    }
    try {
      await createdChannelsApi.create(body)
      c.keep = false
      ok++
    } catch (e) {
      toast.error(`${c.name}: ${errorMessage(e)}`)
    }
  }
  creating.value = false
  if (ok) toast.success(t('content.createdAi.created', { n: ok }, ok))
  void qc.invalidateQueries({ queryKey: [QK, 'created'] })
}

// ---------- verify and fix ----------
const channels = useQuery({
  queryKey: [QK, 'created', 'ai-all'],
  queryFn: () => createdChannelsApi.list({ per_page: 200, sort: 'name' }).then((r) => r.data),
})
const checks = reactive(new Map<number, CreatedChannelCheck | 'running' | 'error'>())
async function verify(c: CreatedChannel) {
  checks.set(c.id, 'running')
  try {
    checks.set(c.id, await createdChannelsApi.verify(c.id))
  } catch {
    checks.set(c.id, 'error')
  }
}
const verifyingAll = ref(false)
async function verifyAll() {
  verifyingAll.value = true
  for (const c of channels.data.value ?? []) {
    if (!verifyingAll.value) break
    await verify(c)
  }
  verifyingAll.value = false
}
const checkOf = (id: number) => {
  const c = checks.get(id)
  return typeof c === 'object' ? c : undefined
}

type Goal = 'fix' | 'new_items' | 'refresh'
const busy = ref<number | null>(null)
const proposal = ref<(AiChannelRevision & { goal: Goal }) | null>(null)
const open = computed({ get: () => proposal.value !== null, set: (v) => !v && (proposal.value = null) })
async function revise(c: CreatedChannel, goal: Goal) {
  busy.value = c.id
  try {
    const bad = (checkOf(c.id)?.items ?? []).filter((i) => i.issue === 'failed' || i.issue === 'disabled').map((i) => i.ref)
    proposal.value = { ...(await createdChannelsApi.aiRevise(c.id, goal, bad)), goal }
  } catch (e) {
    toast.error(errorMessage(e))
  } finally {
    busy.value = null
  }
}
const addedTitles = computed(() => {
  const p = proposal.value
  if (!p) return []
  const set = new Set(p.added)
  return p.items.filter((i) => set.has(refOf(i))).map((i) => i.title)
})
const applying = ref(false)
async function apply() {
  const p = proposal.value
  if (!p) return
  applying.value = true
  try {
    await createdChannelsApi.update(p.id, { items: toItems(p.items) })
    toast.success(t('content.createdAi.applied', { name: p.name }))
    checks.delete(p.id)
    proposal.value = null
    void qc.invalidateQueries({ queryKey: [QK, 'created'] })
  } catch (e) {
    toast.error(errorMessage(e))
  } finally {
    applying.value = false
  }
}
async function removeChannel() {
  const p = proposal.value
  if (!p) return
  if (
    !(await confirm({
      title: t('content.streams.confirmDeleteOne', { name: p.name }),
      description: t('content.streams.confirmDeleteBody'),
      confirmText: t('content.actions.delete'),
      destructive: true,
    }))
  )
    return
  try {
    await createdChannelsApi.remove(p.id)
    toast.success(t('content.createdAi.deleted', { name: p.name }))
    proposal.value = null
    void qc.invalidateQueries({ queryKey: [QK, 'created'] })
  } catch (e) {
    toast.error(errorMessage(e))
  }
}
</script>

<template>
  <PageHeader :title="t('content.createdAi.title')" :description="t('content.createdAi.subtitle')">
    <template #actions>
      <Button variant="outline" as-child><RouterLink to="/created-channels">{{ t('content.created.back') }}</RouterLink></Button>
    </template>
  </PageHeader>

  <p class="mb-4 text-sm text-muted-foreground">{{ t('content.createdAi.safety') }}</p>

  <Tabs v-model="tab">
    <TabsList>
      <TabsTrigger value="create"><Sparkles /> {{ t('content.createdAi.tabCreate') }}</TabsTrigger>
      <TabsTrigger value="verify"><Stethoscope /> {{ t('content.createdAi.tabVerify') }}</TabsTrigger>
    </TabsList>

    <TabsContent value="create" class="flex flex-col gap-4">
      <Card>
        <CardHeader>
          <CardTitle>{{ t('content.createdAi.listTitle') }}</CardTitle>
          <CardDescription>{{ t('content.createdAi.listHint') }}</CardDescription>
        </CardHeader>
        <CardContent class="flex flex-col gap-4">
          <Textarea v-model="text" rows="6" :placeholder="t('content.createdAi.listPlaceholder')" :aria-label="t('content.createdAi.listTitle')" />
          <p v-if="requests.length > 20" class="text-sm text-warning">{{ t('content.createdAi.tooMany') }}</p>
          <div class="grid gap-4 sm:grid-cols-2">
            <label class="flex flex-col gap-1.5 text-sm font-medium">
              {{ t('content.fields.category') }}
              <select v-model="quick.category" :class="inputCls">
                <option value="">{{ t('content.createdAi.noCategory') }}</option>
                <option v-for="c in categories.data.value ?? []" :key="c.id" :value="String(c.id)">{{ c.name }}</option>
              </select>
            </label>
            <div class="flex flex-col gap-3 pt-6 text-sm">
              <label class="flex items-center gap-3"><Switch v-model="quick.shuffle" /> {{ t('content.created.shuffle') }}</label>
              <label class="flex items-center gap-3"><Switch v-model="quick.onDemand" /> {{ t('content.createdAi.onDemand') }}</label>
            </div>
          </div>
          <fieldset v-if="(nodes.data.value ?? []).length" class="flex flex-col gap-2 text-sm">
            <legend class="mb-1 font-medium">{{ t('content.createdAi.servers') }}</legend>
            <div class="flex flex-wrap gap-x-5 gap-y-2">
              <label v-for="n in nodes.data.value" :key="n.id" class="flex items-center gap-2">
                <Checkbox
                  :model-value="quick.nodes.includes(n.id)"
                  @update:model-value="(v) => (quick.nodes = v ? [...quick.nodes, n.id] : quick.nodes.filter((x) => x !== n.id))"
                />
                {{ n.name }}
              </label>
            </div>
          </fieldset>
        </CardContent>
        <CardFooter>
          <Button :disabled="!requests.length || requests.length > 20 || planning" @click="runPlan">
            <Wand2 /> {{ planning ? t('content.createdAi.planning') : t('content.createdAi.plan') }}
          </Button>
        </CardFooter>
      </Card>

      <SkeletonTable v-if="planning" :rows="4" :cols="3" :toolbar="false" />
      <template v-else-if="plan.length">
        <Card v-for="(c, i) in plan" :key="i">
          <CardContent class="flex flex-col gap-3 pt-6">
            <div class="flex flex-wrap items-center gap-3">
              <Checkbox v-model="c.keep" :disabled="!c.items.length" :aria-label="t('content.createdAi.include', { name: c.name })" />
              <Input v-model="c.name" class="max-w-sm" :aria-label="t('content.fields.name')" />
              <Badge variant="secondary">{{ t('content.created.playlist', { count: c.items.length }, c.items.length) }}</Badge>
              <Badge variant="secondary">{{ fmt.duration(c.duration_s) }}</Badge>
              <span class="text-xs text-muted-foreground">{{ t('content.createdAi.from', { request: c.request }) }}</span>
            </div>
            <p v-if="!c.items.length" class="text-sm text-warning">{{ t('content.createdAi.nothingFound') }}</p>
            <details v-else class="text-sm">
              <summary class="cursor-pointer text-muted-foreground">{{ t('content.createdAi.showItems') }}</summary>
              <ol class="mt-2 max-h-60 list-decimal overflow-auto pl-6">
                <li v-for="it in c.items" :key="refOf(it)">{{ it.title }}</li>
              </ol>
            </details>
            <p v-if="c.missing.length" class="text-sm text-muted-foreground">{{ t('content.createdAi.missing', { list: c.missing.join(', ') }) }}</p>
            <p v-if="c.note" class="text-sm text-muted-foreground">{{ c.note }}</p>
          </CardContent>
        </Card>
        <div>
          <Button :disabled="!chosen.length || creating" @click="createAll">
            <ListPlus /> {{ t('content.createdAi.createN', { n: chosen.length }, chosen.length) }}
          </Button>
        </div>
      </template>
    </TabsContent>

    <TabsContent value="verify" class="flex flex-col gap-4">
      <div class="flex flex-wrap items-center gap-3">
        <Button v-if="!verifyingAll" :disabled="!channels.data.value?.length" @click="verifyAll"><Stethoscope /> {{ t('content.createdAi.verifyAll') }}</Button>
        <Button v-else variant="outline" @click="verifyingAll = false">{{ t('common.cancel') }}</Button>
        <span class="text-sm text-muted-foreground">{{ t('content.createdAi.verifyHint') }}</span>
      </div>
      <SkeletonTable v-if="channels.isPending.value" :rows="6" :cols="3" :toolbar="false" />
      <Card v-else>
        <CardContent class="divide-y p-0">
          <div v-for="c in channels.data.value ?? []" :key="c.id" class="flex flex-wrap items-center gap-3 px-4 py-3">
            <div class="min-w-48 flex-1">
              <p class="font-medium">{{ c.name }}</p>
              <p class="text-xs text-muted-foreground">{{ t('content.created.playlist', { count: c.items.length }, c.items.length) }} · {{ fmt.duration(c.total_duration_s) }}</p>
            </div>
            <span class="min-w-40 text-sm" aria-live="polite">
              <template v-if="checks.get(c.id) === 'running'">{{ t('content.createdAi.checking') }}</template>
              <template v-else-if="checks.get(c.id) === 'error'"><span class="text-destructive">{{ t('content.createdAi.checkFailed') }}</span></template>
              <template v-else-if="checkOf(c.id)">
                <span v-if="checkOf(c.id)!.bad" class="inline-flex items-center gap-1 text-destructive"><CircleAlert class="size-4" /> {{ t('content.createdAi.bad', { n: checkOf(c.id)!.bad }, checkOf(c.id)!.bad) }}</span>
                <span v-else class="inline-flex items-center gap-1 text-success"><CircleCheck class="size-4" /> {{ t('content.createdAi.allPlay') }}</span>
              </template>
              <span v-else class="text-muted-foreground">{{ t('content.createdAi.notChecked') }}</span>
            </span>
            <div class="flex flex-wrap gap-2">
              <Button variant="outline" size="sm" :disabled="checks.get(c.id) === 'running'" @click="verify(c)"><Stethoscope /> {{ t('content.createdAi.verify') }}</Button>
              <Button v-if="checkOf(c.id)?.bad" size="sm" :disabled="busy !== null" @click="revise(c, 'fix')"><Wand2 /> {{ t('content.createdAi.fix') }}</Button>
              <Button variant="outline" size="sm" :disabled="busy !== null" @click="revise(c, 'new_items')"><ListPlus /> {{ t('content.createdAi.newItems') }}</Button>
              <Button variant="outline" size="sm" :disabled="busy !== null" @click="revise(c, 'refresh')"><RefreshCw /> {{ t('content.createdAi.refresh') }}</Button>
            </div>
            <p v-if="busy === c.id" class="w-full text-sm text-muted-foreground">{{ t('content.createdAi.thinking') }}</p>
          </div>
        </CardContent>
      </Card>
    </TabsContent>
  </Tabs>

  <ResponsiveDialog v-model:open="open" :title="t('content.createdAi.proposalTitle', { name: proposal?.name ?? '' })" :description="proposal?.reason || undefined">
    <div v-if="proposal" class="flex flex-col gap-3 text-sm">
      <p>
        {{ t('content.createdAi.summary', { added: proposal.added.length, removed: proposal.removed.length, total: proposal.items.length, time: fmt.duration(proposal.duration_s) }) }}
      </p>
      <p v-if="!proposal.keep" class="font-medium text-warning">{{ t('content.createdAi.notWorth') }}</p>
      <details v-if="addedTitles.length">
        <summary class="cursor-pointer text-muted-foreground">{{ t('content.createdAi.addedList') }}</summary>
        <ol class="mt-2 max-h-60 list-decimal overflow-auto pl-6">
          <li v-for="(x, i) in addedTitles" :key="i">{{ x }}</li>
        </ol>
      </details>
    </div>
    <template #footer>
      <Button variant="outline" size="lg" @click="proposal = null">{{ t('common.cancel') }}</Button>
      <Button v-if="proposal && !proposal.keep" variant="destructive" size="lg" @click="removeChannel"><Trash2 /> {{ t('content.createdAi.deleteChannel') }}</Button>
      <Button size="lg" :disabled="applying || !proposal?.items.length" @click="apply">{{ t('content.createdAi.apply') }}</Button>
    </template>
  </ResponsiveDialog>
</template>
