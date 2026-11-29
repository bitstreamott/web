<script setup lang="ts">
import { FolderInput, Trash2 } from '@lucide/vue'
import { useMutation, useQuery, useQueryClient } from '@tanstack/vue-query'
import { computed, reactive, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { RouterLink, useRoute } from 'vue-router'
import { toast } from 'vue-sonner'
import { bouquetsApi, createdChannelsApi, moviesApi, seriesApi, streamsApi, type Paged } from '@/api/content'
import type { BouquetItems, CategoryKind } from '@/api/types'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { useFormat } from '@/composables/useFormat'
import EditorSection from '../shared/EditorSection.vue'
import EditorShell from '../shared/EditorShell.vue'
import { QK, moveItem, useCategories, useEditorGuard, type Option } from '../shared/lib'
import ReorderList from '../shared/ReorderList.vue'
import SearchSelect from '../shared/SearchSelect.vue'

/** What a bouquet contains, per type, in order. Changes are kept here until you save. */
const route = useRoute()
const { t } = useI18n()
const fmt = useFormat()
const qc = useQueryClient()
const id = computed(() => Number(route.params.id))
type Tab = keyof BouquetItems
const TABS: Tab[] = ['live', 'radio', 'movies', 'series']
const catKind: Record<Tab, CategoryKind> = { live: 'live', radio: 'radio', movies: 'movie', series: 'series' }
const tab = ref<Tab>('live')

const bouquet = useQuery({ queryKey: computed(() => [QK, 'bouquet', id.value]), queryFn: () => bouquetsApi.get(id.value) })
const itemsQ = useQuery({ queryKey: computed(() => [QK, 'bouquet-items', id.value]), queryFn: () => bouquetsApi.items(id.value) })

const name = ref('')
const items = ref<BouquetItems>({ live: [], radio: [], movies: [], series: [] })
const baseline = ref('')
watch(() => bouquet.data.value, (b) => b && (name.value = b.name), { immediate: true })
watch(
  () => itemsQ.data.value,
  (v) => {
    if (!v) return
    items.value = { live: [...v.live], radio: [...v.radio], movies: [...v.movies], series: [...v.series] }
    baseline.value = JSON.stringify(items.value)
  },
  { immediate: true },
)
const dirty = computed(() => (baseline.value !== '' && JSON.stringify(items.value) !== baseline.value) || (!!bouquet.data.value && name.value !== bouquet.data.value.name))

// Names of members, read with the bouquet filter of each list.
const names = reactive(new Map<string, string>())
const byBouquet = { per_page: 500 }
const named = (tabName: Tab, p: Promise<Paged<{ id: number; name: string }>>) => p.then((r) => r.data.forEach((x) => names.set(`${tabName}:${x.id}`, x.name)))
useQuery({
  queryKey: computed(() => [QK, 'bouquet-names', id.value]),
  queryFn: async () => {
    const q = { ...byBouquet, bouquet_id: id.value }
    await Promise.allSettled([
      named('live', streamsApi.list(q)),
      named('live', createdChannelsApi.list(q)),
      named('radio', streamsApi.radios(q)),
      named('movies', moviesApi.list(q)),
      named('series', seriesApi.list(q)),
    ])
    return true
  },
  meta: { silent: true },
})
const nameOf = (tb: Tab, i: number) => names.get(`${tb}:${i}`) ?? `#${i}`

const finders: Record<Tab, (q: string) => Promise<Option[]>> = {
  live: (q) => streamsApi.list({ q, per_page: 20 }).then((r) => r.data.map((s) => ({ value: s.id, label: s.name }))),
  radio: (q) => streamsApi.radios({ q, per_page: 20 }).then((r) => r.data.map((s) => ({ value: s.id, label: s.name }))),
  movies: (q) => moviesApi.list({ q, per_page: 20 }).then((r) => r.data.map((s) => ({ value: s.id, label: s.name, hint: s.year ? String(s.year) : undefined }))),
  series: (q) => seriesApi.list({ q, per_page: 20 }).then((r) => r.data.map((s) => ({ value: s.id, label: s.name }))),
}
const picked = ref<number | null>(null)
function add(o: Option) {
  names.set(`${tab.value}:${o.value}`, o.label)
  if (!items.value[tab.value].includes(o.value)) items.value[tab.value] = [...items.value[tab.value], o.value]
  picked.value = null
}
const remove = (i: number) => (items.value[tab.value] = items.value[tab.value].filter((x) => x !== i))
// Several at once: tick items, then remove them together (changes wait for Save).
const ticked = ref<number[]>([])
watch(tab, () => (ticked.value = []))
const tick = (i: number, on: boolean) => (ticked.value = on ? [...ticked.value, i] : ticked.value.filter((x) => x !== i))
function removeTicked() {
  const drop = new Set(ticked.value)
  items.value[tab.value] = items.value[tab.value].filter((x) => !drop.has(x))
  ticked.value = []
}

const kindRef = computed(() => catKind[tab.value])
const categories = useCategories(kindRef)
const fromCategory = ref('')
const addCategory = useMutation({
  mutationFn: async () => {
    const q = { category_id: Number(fromCategory.value), per_page: 500 }
    const lists: Record<Tab, () => Promise<Paged<{ id: number; name: string }>>> = {
      live: () => streamsApi.list(q),
      radio: () => streamsApi.radios(q),
      movies: () => moviesApi.list(q),
      series: () => seriesApi.list(q),
    }
    return (await lists[tab.value]()).data
  },
  onSuccess: (found) => {
    const have = new Set(items.value[tab.value])
    const fresh = found.filter((x) => !have.has(x.id))
    fresh.forEach((x) => names.set(`${tab.value}:${x.id}`, x.name))
    items.value[tab.value] = [...items.value[tab.value], ...fresh.map((x) => x.id)]
    toast.success(t('content.bouquets.addedFromCategory', { count: fresh.length }, fresh.length))
    fromCategory.value = ''
  },
})

const saving = ref(false)
async function save() {
  if (!dirty.value || saving.value) return
  saving.value = true
  try {
    if (bouquet.data.value && name.value.trim() && name.value !== bouquet.data.value.name) {
      const b = await bouquetsApi.update(id.value, { name: name.value.trim() })
      qc.setQueryData([QK, 'bouquet', id.value], b)
    }
    const saved = await bouquetsApi.replaceItems(id.value, items.value)
    qc.setQueryData([QK, 'bouquet-items', id.value], saved)
    baseline.value = JSON.stringify(items.value)
    void qc.invalidateQueries({ queryKey: [QK, 'bouquets'] })
    toast.success(t('content.editor.saved', { name: name.value }))
  } finally {
    saving.value = false
  }
}
useEditorGuard(dirty, save)
</script>

<template>
  <EditorShell
    :title="name || bouquet.data.value?.name || ''"
    back-to="/bouquets"
    :back-label="t('content.bouquets.back')"
    :sections="[
      { id: 'basics', label: t('content.editor.basics') },
      { id: 'content', label: t('content.bouquets.contents') },
    ]"
    :dirty="dirty"
    :saving="saving"
    :loading="bouquet.isPending.value || itemsQ.isPending.value"
    @save="save"
  >
    <EditorSection id="basics" :title="t('content.editor.basics')">
      <div class="flex max-w-md flex-col gap-1.5">
        <label for="bouquet-name" class="text-sm font-medium">{{ t('content.fields.name') }}</label>
        <input id="bouquet-name" v-model="name" class="h-11 rounded-lg border border-input bg-card px-3 text-base outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 md:h-9 md:text-sm dark:bg-input/30" />
      </div>
    </EditorSection>

    <EditorSection id="content" :title="t('content.bouquets.contents')" :description="t('content.bouquets.contentsHint')">
      <RouterLink to="/packages" class="text-sm text-primary underline-offset-4 hover:underline">{{ t('content.bouquets.plansLink') }}</RouterLink>
      <Tabs v-model="tab">
        <TabsList class="h-10 w-full sm:w-auto">
          <TabsTrigger v-for="k in TABS" :key="k" :value="k" class="px-3">
            {{ t(`content.bouquets.tabs.${k}`) }} <span class="text-xs text-muted-foreground tabular">{{ fmt.number(items[k].length) }}</span>
          </TabsTrigger>
        </TabsList>
      </Tabs>
      <div class="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div class="flex flex-col gap-1.5">
          <label for="bouquet-add" class="text-sm font-medium">{{ t('content.bouquets.addOne') }}</label>
          <SearchSelect id="bouquet-add" v-model="picked" :cache-key="`bouquet-${tab}`" :fetch="finders[tab]" @pick="add" />
        </div>
        <div class="flex flex-col gap-1.5">
          <span id="from-cat" class="text-sm font-medium">{{ t('content.bouquets.addCategory') }}</span>
          <div class="flex gap-2">
            <Select v-model="fromCategory">
              <SelectTrigger class="h-11 min-w-0 flex-1 md:h-9" aria-labelledby="from-cat"><SelectValue :placeholder="t('content.bouquets.pickCategory')" /></SelectTrigger>
              <SelectContent class="max-h-72">
                <SelectItem v-for="c in categories.data.value ?? []" :key="c.id" :value="String(c.id)">{{ c.name }} ({{ fmt.number(c.item_count) }})</SelectItem>
              </SelectContent>
            </Select>
            <Button variant="outline" class="h-11 md:h-9" :disabled="!fromCategory || addCategory.isPending.value" @click="addCategory.mutate()"><FolderInput /> {{ t('content.actions.add') }}</Button>
          </div>
        </div>
      </div>
      <div v-if="items[tab].length" class="flex flex-wrap items-center gap-2">
        <Button variant="ghost" size="sm" @click="ticked = ticked.length === items[tab].length ? [] : [...items[tab]]">{{ t('content.bouquets.selectAll') }}</Button>
        <Button v-if="ticked.length" variant="outline" size="sm" @click="removeTicked"><Trash2 /> {{ t('content.bouquets.removeSelected', { count: ticked.length }) }}</Button>
      </div>
      <p v-if="!items[tab].length" class="rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground">{{ t('content.bouquets.emptyTab') }}</p>
      <ReorderList
        v-else
        dense
        :items="items[tab]"
        :item-key="(i) => i"
        :item-label="(i) => nameOf(tab, i)"
        @move="(f, to) => (items[tab] = moveItem(items[tab], f, to))"
      >
        <template #default="{ item: i }">
          <div class="flex items-center gap-2 pt-0.5">
            <Checkbox :model-value="ticked.includes(i)" :aria-label="nameOf(tab, i)" @update:model-value="(v) => tick(i, v === true)" />
            <span class="min-w-0 flex-1 truncate text-sm">{{ nameOf(tab, i) }}</span>
            <Button variant="ghost" size="icon-sm" :aria-label="t('content.actions.removeName', { name: nameOf(tab, i) })" @click="remove(i)"><Trash2 /></Button>
          </div>
        </template>
      </ReorderList>
    </EditorSection>
  </EditorShell>
</template>
