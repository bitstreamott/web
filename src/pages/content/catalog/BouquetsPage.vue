<script setup lang="ts">
import { Layers, Pencil, Plus, Trash2 } from '@lucide/vue'
import { useMutation, useQueryClient } from '@tanstack/vue-query'
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { RouterLink, useRouter } from 'vue-router'
import { toast } from 'vue-sonner'
import { bouquetsApi } from '@/api/content'
import type { Bouquet } from '@/api/types'
import EmptyState from '@/components/common/EmptyState.vue'
import PageHeader from '@/components/common/PageHeader.vue'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { confirm } from '@/composables/useConfirm'
import { useFormat } from '@/composables/useFormat'
import { QK, invalidateBouquets, moveItem, useBouquets } from '../shared/lib'
import ReorderList from '../shared/ReorderList.vue'

/** Bouquets are the channel packs lines and plans give access to. Order is the order apps show. */
const { t } = useI18n()
const fmt = useFormat()
const router = useRouter()
const qc = useQueryClient()
const list = useBouquets()
const rows = computed(() => list.data.value ?? [])
const key = [QK, 'bouquets']

const reorder = useMutation({
  mutationFn: (ids: number[]) => bouquetsApi.reorder(ids),
  onMutate: (ids) => {
    const prev = qc.getQueryData<Bouquet[]>(key)
    if (prev) qc.setQueryData(key, ids.map((id) => prev.find((b) => b.id === id)!))
    return { prev }
  },
  onError: (_e, _v, ctx) => ctx?.prev && qc.setQueryData(key, ctx.prev),
  onSuccess: () => {
    toast.success(t('content.bouquets.reordered'))
    void invalidateBouquets(qc)
  },
})
const newName = ref('')
const create = useMutation({
  mutationFn: () => bouquetsApi.create({ name: newName.value.trim(), position: rows.value.length }),
  onSuccess: (b) => {
    toast.success(t('content.bouquets.created', { name: b.name }))
    newName.value = ''
    void invalidateBouquets(qc)
    void router.push(`/bouquets/${b.id}`)
  },
})
async function remove(b: Bouquet) {
  if (await confirm({ title: t('content.bouquets.confirmDelete', { name: b.name }), description: t('content.bouquets.confirmDeleteBody'), confirmText: t('content.bouquets.delete'), destructive: true })) {
    await bouquetsApi.remove(b.id)
    toast.success(t('content.editor.deleted', { name: b.name }))
    void invalidateBouquets(qc)
  }
}
const summary = (b: Bouquet) =>
  [
    b.counts.live && t('content.bouquets.countLive', { count: fmt.number(b.counts.live) }, b.counts.live),
    b.counts.radio && t('content.bouquets.countRadio', { count: fmt.number(b.counts.radio) }, b.counts.radio),
    b.counts.movies && t('content.bouquets.countMovies', { count: fmt.number(b.counts.movies) }, b.counts.movies),
    b.counts.series && t('content.bouquets.countSeries', { count: fmt.number(b.counts.series) }, b.counts.series),
  ]
    .filter(Boolean)
    .join(', ') || t('content.bouquets.emptyPack')
</script>

<template>
  <PageHeader :title="t('content.bouquets.title')" :description="t('content.bouquets.subtitle')" />
  <form class="mb-4 flex max-w-xl gap-2" @submit.prevent="newName.trim() && create.mutate()">
    <label for="new-bouquet" class="sr-only">{{ t('content.bouquets.newName') }}</label>
    <input
      id="new-bouquet"
      v-model="newName"
      :placeholder="t('content.bouquets.newPlaceholder')"
      class="h-10 min-w-0 flex-1 rounded-lg border border-input bg-card px-3 text-base outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 md:h-9 md:text-sm dark:bg-input/30"
    />
    <Button type="submit" class="h-10 md:h-9" :disabled="!newName.trim() || create.isPending.value"><Plus /> {{ t('content.bouquets.add') }}</Button>
  </form>
  <div class="max-w-3xl">
    <div v-if="list.isPending.value" class="flex flex-col gap-2"><Skeleton v-for="i in 4" :key="i" class="h-16 w-full" /></div>
    <EmptyState v-else-if="!rows.length" :icon="Layers" :title="t('content.bouquets.emptyTitle')" :description="t('content.bouquets.emptyBody')" />
    <ReorderList v-else :items="rows" :item-key="(b) => b.id" :item-label="(b) => b.name" @move="(f, to) => reorder.mutate(moveItem(rows, f, to).map((b) => b.id))">
      <template #default="{ item: b }">
        <div class="flex items-center gap-2">
          <RouterLink :to="`/bouquets/${b.id}`" class="min-w-0 flex-1 rounded-md hover:underline focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none">
            <span class="block truncate text-sm font-medium">{{ b.name }}</span>
            <span class="block truncate text-xs text-muted-foreground">{{ summary(b) }}</span>
          </RouterLink>
          <Button variant="ghost" size="icon-sm" as-child><RouterLink :to="`/bouquets/${b.id}`" :aria-label="t('content.actions.editName', { name: b.name })"><Pencil /></RouterLink></Button>
          <Button variant="ghost" size="icon-sm" :aria-label="t('content.actions.deleteName', { name: b.name })" @click="remove(b)"><Trash2 /></Button>
        </div>
      </template>
    </ReorderList>
  </div>
</template>
