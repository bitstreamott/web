<script setup lang="ts">
import { Check, Pencil, Plus, Tags, Trash2, X } from '@lucide/vue'
import { useMutation, useQueryClient } from '@tanstack/vue-query'
import { computed, nextTick, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute, useRouter } from 'vue-router'
import { toast } from 'vue-sonner'
import { categoriesApi } from '@/api/content'
import type { Category, CategoryKind } from '@/api/types'
import EmptyState from '@/components/common/EmptyState.vue'
import PageHeader from '@/components/common/PageHeader.vue'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { confirm } from '@/composables/useConfirm'
import { useFormat } from '@/composables/useFormat'
import { QK, moveItem, useCategories } from '../shared/lib'
import ReorderList from '../shared/ReorderList.vue'
import { Switch } from '@/components/ui/switch'

/** Categories per content kind. Order here is the order apps show. Reorder saves right away. */
const { t } = useI18n()
const fmt = useFormat()
const route = useRoute()
const router = useRouter()
const qc = useQueryClient()
const KINDS = ['live', 'movie', 'series', 'radio'] as const
const kind = computed<CategoryKind>({
  get: () => (KINDS.includes(route.query.kind as CategoryKind) ? (route.query.kind as CategoryKind) : 'live'),
  set: (v) => void router.replace({ query: { kind: v } }),
})
const list = useCategories(kind)
const key = computed(() => [QK, 'categories', kind.value])
const rows = computed(() => list.data.value ?? [])

const reorder = useMutation({
  mutationFn: (ids: number[]) => categoriesApi.reorder(kind.value, ids),
  onMutate: (ids) => {
    const prev = qc.getQueryData<Category[]>(key.value)
    if (prev) qc.setQueryData(key.value, ids.map((id) => prev.find((c) => c.id === id)!))
    return { prev }
  },
  onError: (_e, _v, ctx) => ctx?.prev && qc.setQueryData(key.value, ctx.prev),
  onSuccess: () => toast.success(t('content.categories.reordered')),
})
const onMove = (from: number, to: number) => reorder.mutate(moveItem(rows.value, from, to).map((c) => c.id))

const newName = ref('')
const newAdult = ref(false)
const create = useMutation({
  mutationFn: () => categoriesApi.create({ kind: kind.value, name: newName.value.trim(), position: rows.value.length, is_adult: newAdult.value }),
  onSuccess: (c) => {
    toast.success(t('content.categories.created', { name: c.name }))
    newName.value = ''
    newAdult.value = false
    void qc.invalidateQueries({ queryKey: [QK, 'categories'] })
  },
})

const editing = ref<number | null>(null)
const editName = ref('')
async function startEdit(c: Category) {
  editing.value = c.id
  editName.value = c.name
  await nextTick()
  document.getElementById(`cat-edit-${c.id}`)?.focus()
}
const rename = useMutation({
  mutationFn: (c: Category) => categoriesApi.update(c.id, { name: editName.value.trim() }),
  onSuccess: (c) => {
    toast.success(t('content.categories.renamed', { name: c.name }))
    editing.value = null
    void qc.invalidateQueries({ queryKey: [QK, 'categories'] })
  },
})
const setAdult = useMutation({
  mutationFn: (x: { c: Category; v: boolean }) => categoriesApi.update(x.c.id, { is_adult: x.v }),
  onSuccess: (c) => {
    toast.success(t(c.is_adult ? 'content.categories.adultOn' : 'content.categories.adultOff', { name: c.name }))
    void qc.invalidateQueries({ queryKey: [QK, 'categories'] })
  },
})
async function remove(c: Category) {
  if (
    await confirm({
      title: t('content.categories.confirmDelete', { name: c.name }),
      description: t('content.categories.confirmDeleteBody', { count: c.item_count }, c.item_count),
      confirmText: t('content.categories.delete'),
      destructive: true,
    })
  ) {
    await categoriesApi.remove(c.id)
    toast.success(t('content.categories.deleted', { name: c.name }))
    void qc.invalidateQueries({ queryKey: [QK, 'categories'] })
  }
}
</script>

<template>
  <PageHeader :title="t('content.categories.title')" :description="t('content.categories.subtitle')" />
  <Tabs :model-value="kind" @update:model-value="(v) => (kind = v as CategoryKind)">
    <TabsList class="mb-4 h-10 w-full sm:w-auto">
      <TabsTrigger v-for="k in KINDS" :key="k" :value="k" class="px-3">{{ t(`content.kinds.${k}`) }}</TabsTrigger>
    </TabsList>
  </Tabs>

  <!-- Add row: name, adult toggle, add button on one line. -->
  <form class="mb-4 flex max-w-3xl flex-wrap items-center gap-2" @submit.prevent="newName.trim() && create.mutate()">
    <label for="new-category" class="sr-only">{{ t('content.categories.newName') }}</label>
    <input
      id="new-category"
      v-model="newName"
      :placeholder="t('content.categories.newPlaceholder', { kind: t(`content.kinds.${kind}`) })"
      class="h-10 min-w-48 flex-1 rounded-lg border border-input bg-card px-3 text-base outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 md:h-9 md:text-sm dark:bg-input/30"
    />
    <label class="flex h-10 items-center gap-1.5 text-sm text-muted-foreground md:h-9" :title="t('content.categories.adultHint')">
      <Switch v-model="newAdult" /> {{ t('content.categories.adultShort') }}
    </label>
    <Button type="submit" class="h-10 md:h-9" :disabled="!newName.trim() || create.isPending.value"><Plus /> {{ t('content.categories.add') }}</Button>
  </form>

  <div class="max-w-3xl">
    <div v-if="list.isPending.value" class="flex flex-col gap-2"><Skeleton v-for="i in 8" :key="i" class="h-9 w-full" /></div>
    <EmptyState v-else-if="!rows.length" :icon="Tags" :title="t('content.categories.emptyTitle')" :description="t('content.categories.emptyBody')" />
    <template v-else>
      <p class="mb-2 text-[13px] text-muted-foreground">{{ t('content.categories.reorderHint') }}</p>
      <ReorderList compact :items="rows" :item-key="(c) => c.id" :item-label="(c) => c.name" @move="onMove">
        <template #default="{ item: c }">
          <form v-if="editing === c.id" class="flex min-h-8 items-center gap-2" @submit.prevent="editName.trim() && rename.mutate(c)" @keydown.esc="editing = null">
            <label :for="`cat-edit-${c.id}`" class="sr-only">{{ t('content.fields.name') }}</label>
            <input :id="`cat-edit-${c.id}`" v-model="editName" class="h-8 min-w-0 flex-1 rounded-md border border-input bg-card px-2 text-sm outline-none focus-visible:ring-3 focus-visible:ring-ring/50" />
            <Button type="submit" size="icon-sm" :aria-label="t('content.actions.save')"><Check /></Button>
            <Button type="button" variant="ghost" size="icon-sm" :aria-label="t('common.cancel')" @click="editing = null"><X /></Button>
          </form>
          <div v-else class="flex min-h-8 items-center gap-3">
            <span class="min-w-0 flex-1 truncate text-sm font-medium">{{ c.name }}</span>
            <span class="w-24 shrink-0 text-right text-xs text-muted-foreground tabular">{{ t('content.categories.items', { count: fmt.number(c.item_count) }, c.item_count) }}</span>
            <label class="flex items-center gap-1.5 text-xs text-muted-foreground" :title="t('content.categories.adultHint')">
              <Switch :model-value="!!c.is_adult" :aria-label="t('content.categories.adultName', { name: c.name })" @update:model-value="(v: boolean) => setAdult.mutate({ c, v })" />
              {{ t('content.categories.adultShort') }}
            </label>
            <Button variant="ghost" size="icon-sm" :aria-label="t('content.actions.renameName', { name: c.name })" @click="startEdit(c)"><Pencil /></Button>
            <Button variant="ghost" size="icon-sm" :aria-label="t('content.actions.deleteName', { name: c.name })" @click="remove(c)"><Trash2 /></Button>
          </div>
        </template>
      </ReorderList>
    </template>
  </div>
</template>
