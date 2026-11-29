<script setup lang="ts">
import { ArrowDown01, ArrowDownAZ, Layers, Save } from '@lucide/vue'
import { useQuery } from '@tanstack/vue-query'
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { toast } from 'vue-sonner'
import { categoriesApi } from '@/api/content'
import { toastError } from '@/api/errors'
import { toolsApi } from '@/api/tools'
import type { ChannelOrderItem } from '@/api/types'
import EmptyState from '@/components/common/EmptyState.vue'
import PageHeader from '@/components/common/PageHeader.vue'
import QueryError from '@/components/common/QueryError.vue'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { useAuthStore } from '@/stores/auth'
import FilterSelect from '@/pages/content/shared/FilterSelect.vue'
import ReorderList from '@/pages/content/shared/ReorderList.vue'

/** XC_VM channel_order: the order players see in player_api, get.php and M3U, globally or per category. */
type Kind = 'live' | 'radio' | 'movie'
const { t } = useI18n()
const auth = useAuthStore()
const kinds = computed(() => (['live', 'radio', 'movie'] as Kind[]).filter((k) => auth.can(k === 'movie' ? 'vod:write' : 'streams:write')))
const kind = ref<Kind>(kinds.value[0] ?? 'live')
const category = ref('')
watch(kind, () => (category.value = ''))

const cats = useQuery({ queryKey: ['tools', 'cats', kind], queryFn: () => categoriesApi.all(kind.value) })
const catOptions = computed(() => (cats.data.value ?? []).map((c) => ({ value: String(c.id), label: c.name })))
const catPos = computed(() => new Map((cats.data.value ?? []).map((c) => [c.id, c.position])))

const q = useQuery({
  queryKey: ['tools', 'order', kind, category],
  queryFn: () => toolsApi.order(kind.value, category.value ? Number(category.value) : undefined),
  meta: { silent: true },
})
const items = ref<ChannelOrderItem[]>([])
const dirty = ref(false)
watch(
  () => q.data.value,
  (d) => {
    items.value = [...(d ?? [])]
    dirty.value = false
  },
  { immediate: true },
)

function move(from: number, to: number) {
  const [it] = items.value.splice(from, 1)
  if (it) items.value.splice(to, 0, it)
  dirty.value = true
}
const coll = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' })
function sortBy(how: 'name' | 'id' | 'category') {
  const by = {
    name: (a: ChannelOrderItem, b: ChannelOrderItem) => coll.compare(a.name, b.name),
    id: (a: ChannelOrderItem, b: ChannelOrderItem) => a.id - b.id,
    category: (a: ChannelOrderItem, b: ChannelOrderItem) =>
      (catPos.value.get(a.category_id ?? -1) ?? 1e9) - (catPos.value.get(b.category_id ?? -1) ?? 1e9) || coll.compare(a.name, b.name),
  }[how]
  items.value = [...items.value].sort(by)
  dirty.value = true
}

const saving = ref(false)
async function save() {
  saving.value = true
  try {
    await toolsApi.saveOrder(kind.value, items.value.map((i) => i.id), category.value ? Number(category.value) : undefined)
    toast.success(t('tools.order.saved'))
    await q.refetch()
  } catch (e) {
    toastError(e)
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <PageHeader pinned :title="t('nav.channelOrder')" :description="t('tools.order.subtitle')">
    <template #actions>
      <Button :disabled="!dirty || saving" @click="save"><Save /> {{ t('tools.order.save') }}</Button>
    </template>
  </PageHeader>
  <div class="mb-4 flex flex-wrap items-center gap-2">
    <Tabs :model-value="kind" @update:model-value="(v) => (kind = v as Kind)">
      <TabsList class="h-10">
        <TabsTrigger v-for="k in kinds" :key="k" :value="k" class="px-3">{{ t(`tools.order.kind.${k}`) }}</TabsTrigger>
      </TabsList>
    </Tabs>
    <FilterSelect v-model="category" :label="t('tools.common.category')" :options="catOptions" />
    <div class="flex flex-wrap gap-2 sm:ml-auto">
      <Button variant="outline" size="sm" @click="sortBy('name')"><ArrowDownAZ /> {{ t('tools.order.sortName') }}</Button>
      <Button variant="outline" size="sm" @click="sortBy('id')"><ArrowDown01 /> {{ t('tools.order.sortNumber') }}</Button>
      <Button v-if="!category" variant="outline" size="sm" @click="sortBy('category')"><Layers /> {{ t('tools.order.sortCategory') }}</Button>
    </div>
  </div>
  <p class="mb-3 text-sm text-muted-foreground">{{ t('tools.order.hint') }}</p>
  <QueryError v-if="q.isError.value" :error="q.error.value" @retry="q.refetch()" />
  <div v-else-if="q.isPending.value" class="flex flex-col gap-2"><Skeleton v-for="i in 6" :key="i" class="h-12" /></div>
  <EmptyState v-else-if="!items.length" :title="t('tools.order.empty')" />
  <ReorderList v-else compact :items="items" :item-key="(i) => i.id" :item-label="(i) => i.name" @move="move">
    <template #default="{ item }">
      <div class="flex min-w-0 items-center gap-3">
        <img v-if="item.logo_url" :src="item.logo_url" alt="" class="size-7 shrink-0 rounded object-contain" loading="lazy" />
        <div class="min-w-0">
          <p class="truncate text-sm font-medium">{{ item.name }}</p>
          <p class="truncate text-xs text-muted-foreground">#{{ item.id }} · {{ item.category_name ?? t('tools.order.noCategory') }}</p>
        </div>
      </div>
    </template>
  </ReorderList>
</template>
