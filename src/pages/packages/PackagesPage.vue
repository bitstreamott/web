<script setup lang="ts">
import { Clock, Package as PackageIcon, Pencil, Plus, Trash2 } from '@lucide/vue'
import { useMutation, useQuery, useQueryClient } from '@tanstack/vue-query'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { RouterLink } from 'vue-router'
import { toast } from 'vue-sonner'
import { groupsApi, packagesApi } from '@/api/ops'
import type { Package } from '@/api/types'
import CountryFlag from '@/components/common/CountryFlag.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import PageHeader from '@/components/common/PageHeader.vue'
import QueryError from '@/components/common/QueryError.vue'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { confirm } from '@/composables/useConfirm'
import { useFormat } from '@/composables/useFormat'
import { useAuthStore } from '@/stores/auth'
import { usePackageText } from './usePackageText'

const { t } = useI18n()
const fmt = useFormat()
const qc = useQueryClient()
const auth = useAuthStore()
const text = usePackageText()
const canWrite = computed(() => auth.can('packages:write'))

// ponytail: one page of 200, panels have a handful of packages. Add paging if someone hits the cap.
const packages = useQuery({
  queryKey: ['ops', 'packages', 'all'],
  queryFn: () => packagesApi.list({ per_page: 200, sort: 'name' }),
  meta: { silent: true },
})
const rows = computed(() => packages.data.value?.data ?? [])
const groups = useQuery({ queryKey: ['ops', 'groups', 'all'], queryFn: () => groupsApi.list({ per_page: 200 }), enabled: canWrite, meta: { silent: true } })
const groupNames = (ids: number[] | undefined) =>
  ids?.length ? ids.map((id) => groups.data.value?.data.find((g) => g.id === id)?.name ?? `#${id}`).join(', ') : t('ops.packages.noGroups')

const remove = useMutation({
  mutationFn: (p: Package) => packagesApi.remove(p.id),
  onSuccess: (_r, p) => {
    toast.success(t('ops.packages.toast.deleted', { name: p.name }))
    void qc.invalidateQueries({ queryKey: ['ops', 'packages'] })
  },
})
async function onDelete(p: Package) {
  const ok = await confirm({
    title: t('ops.packages.confirmDelete.title', { name: p.name }),
    description: p.line_count
      ? t('ops.packages.confirmDelete.bodyLines', { count: fmt.number(p.line_count) }, p.line_count)
      : t('ops.packages.confirmDelete.body'),
    confirmText: t('ops.packages.confirmDelete.action'),
    destructive: true,
  })
  if (ok) remove.mutate(p)
}
const outputs = (p: Package) => (p.allowed_outputs ?? []).map((o) => ({ ts: 'TS', m3u8: 'HLS', mpd: 'DASH' })[o]).join(', ') || '-'
</script>

<template>
  <PageHeader :title="t('ops.packages.title')" :description="t('ops.packages.subtitle')">
    <template #actions>
      <Button v-if="canWrite" as-child class="h-10 md:h-8"><RouterLink to="/packages/new"><Plus /> {{ t('ops.packages.new') }}</RouterLink></Button>
    </template>
  </PageHeader>

  <QueryError v-if="packages.isError.value" :error="packages.error.value" @retry="packages.refetch()" />

  <ul v-else-if="packages.isPending.value" class="grid gap-3 sm:grid-cols-2 xl:grid-cols-3" :aria-label="t('ops.common.loading')">
    <li v-for="i in 3" :key="i" class="rounded-xl border bg-card p-4"><Skeleton class="h-5 w-1/2" /><Skeleton class="mt-4 h-4 w-3/4" /><Skeleton class="mt-2 h-4 w-2/3" /></li>
  </ul>

  <EmptyState v-else-if="rows.length === 0" :icon="PackageIcon" :title="t('ops.packages.empty.title')" :description="t('ops.packages.empty.body')">
    <Button v-if="canWrite" as-child><RouterLink to="/packages/new"><Plus /> {{ t('ops.packages.new') }}</RouterLink></Button>
  </EmptyState>

  <ul v-else class="grid gap-3 sm:grid-cols-2 xl:grid-cols-3" :aria-label="t('ops.packages.label')">
    <li v-for="p in rows" :key="p.id" class="flex flex-col rounded-xl border bg-card p-4">
      <div class="flex items-start justify-between gap-3">
        <h2 class="min-w-0 text-base font-semibold break-words">{{ p.name }}</h2>
        <Badge variant="outline" class="shrink-0 tabular">{{ t('ops.packages.lines', { count: fmt.number(p.line_count) }, p.line_count) }}</Badge>
      </div>

      <dl class="mt-3 flex flex-col gap-2 text-sm">
        <div class="flex gap-2">
          <dt class="w-14 shrink-0 text-muted-foreground">{{ t('ops.packages.official') }}</dt>
          <dd class="font-medium">{{ p.allow_official ? text.official(p) : t('ops.packages.notSold') }}</dd>
        </div>
        <div class="flex gap-2">
          <dt class="w-14 shrink-0 text-muted-foreground">{{ t('ops.packages.trial') }}</dt>
          <dd :class="p.allow_trial ? '' : 'text-muted-foreground'">
            <template v-if="p.allow_trial"><Clock class="mr-1 inline size-3.5 align-[-2px] text-info" aria-hidden="true" />{{ text.duration(p.trial_duration) }}, {{ text.credits(p.trial_credits) }}</template>
            <template v-else>{{ t('ops.packages.noTrial') }}</template>
          </dd>
        </div>
      </dl>

      <div class="mt-3 flex flex-wrap gap-1.5 text-xs">
        <Badge variant="secondary">{{ t('ops.packages.outputs') }}: {{ outputs(p) }}</Badge>
        <Badge v-if="p.is_restreamer" variant="secondary">{{ t('ops.packages.restreamer') }}</Badge>
        <Badge v-if="p.forced_country" variant="secondary"><CountryFlag :code="p.forced_country" decorative /> {{ t('ops.packages.country', { country: fmt.country(p.forced_country) }) }}</Badge>
      </div>
      <p v-if="canWrite" class="mt-3 text-xs text-muted-foreground">{{ t('ops.packages.groups') }}: {{ groupNames(p.group_ids) }}</p>

      <div v-if="canWrite" class="mt-auto pt-4"><div class="flex gap-2 border-t pt-3 [&_button]:min-h-10 md:[&_button]:min-h-8">
        <Button variant="outline" as-child class="flex-1 min-h-10 md:min-h-8"><RouterLink :to="`/packages/${p.id}`" :aria-label="t('ops.packages.actions.editFor', { name: p.name })"><Pencil /> {{ t('ops.packages.actions.edit') }}</RouterLink></Button>
        <Button variant="ghost" class="text-destructive" :aria-label="t('ops.packages.actions.deleteFor', { name: p.name })" @click="onDelete(p)"><Trash2 /> {{ t('ops.packages.actions.delete') }}</Button>
      </div></div>
    </li>
  </ul>

</template>
