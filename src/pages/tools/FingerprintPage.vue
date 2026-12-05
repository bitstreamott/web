<script setup lang="ts">
import { Fingerprint, Tv } from '@lucide/vue'
import { useQuery } from '@tanstack/vue-query'
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { connectionsApi } from '@/api/ops'
import EmptyState from '@/components/common/EmptyState.vue'
import PageHeader from '@/components/common/PageHeader.vue'
import QueryError from '@/components/common/QueryError.vue'
import SkeletonList from '@/components/common/skeletons/SkeletonList.vue'
import FingerprintDialog from '@/components/ops/FingerprintDialog.vue'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'

/** XC_VM fingerprint page: the live channels people watch now, one click to mark them. */
const { t } = useI18n()

// ponytail: first 500 live viewers only (API page limit); page through the API if a panel ever has more.
const q = useQuery({
  queryKey: ['connections', 'fingerprint'],
  queryFn: () => connectionsApi.list({ content_kind: 'live', per_page: 500 }),
  refetchInterval: 10_000,
})
const channels = computed(() => {
  const m = new Map<number, { id: number; name: string; viewers: number }>()
  for (const c of q.data.value?.data ?? []) {
    const e = m.get(c.content_id) ?? { id: c.content_id, name: c.content_name ?? `#${c.content_id}`, viewers: 0 }
    e.viewers++
    m.set(c.content_id, e)
  }
  return [...m.values()].sort((a, b) => b.viewers - a.viewers)
})

const target = ref<{ contentId: number; name: string } | null>(null)
const open = ref(false)
function mark(c: { id: number; name: string }) {
  target.value = { contentId: c.id, name: c.name }
  open.value = true
}
</script>

<template>
  <PageHeader :title="t('nav.fingerprint')" :description="t('ops.fingerprint.pageHint')" />
  <QueryError v-if="q.isError.value" :error="q.error.value" @retry="q.refetch()" />
  <SkeletonList v-else-if="q.isPending.value" :rows="4" />
  <EmptyState v-else-if="!channels.length" :icon="Tv" :title="t('ops.fingerprint.noViewers')" />
  <Card v-else>
    <CardContent class="p-0">
      <ul class="divide-y">
        <li v-for="c in channels" :key="c.id" class="flex items-center justify-between gap-3 px-4 py-3">
          <span class="min-w-0">
            <span class="block truncate font-medium">{{ c.name }}</span>
            <span class="text-xs text-muted-foreground">{{ t('ops.fingerprint.viewers', { count: c.viewers }, c.viewers) }}</span>
          </span>
          <Button variant="outline" size="sm" @click="mark(c)"><Fingerprint /> {{ t('ops.fingerprint.action') }}</Button>
        </li>
      </ul>
    </CardContent>
  </Card>
  <FingerprintDialog v-model:open="open" :target="target" />
</template>
