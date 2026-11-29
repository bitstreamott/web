<script setup lang="ts">
import { Zap } from '@lucide/vue'
import { useMutation, useQuery } from '@tanstack/vue-query'
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { toast } from 'vue-sonner'
import { settingsApi } from '@/api/ops'
import type { CacheTarget } from '@/api/types'
import Meter from '@/components/common/Meter.vue'
import QueryError from '@/components/common/QueryError.vue'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from '@/components/ui/card'
import { Checkbox } from '@/components/ui/checkbox'
import { Skeleton } from '@/components/ui/skeleton'
import { confirm } from '@/composables/useConfirm'
import { useFormat } from '@/composables/useFormat'

const { t } = useI18n()
const fmt = useFormat()
const stats = useQuery({ queryKey: ['cache-stats'], queryFn: settingsApi.cacheStats, meta: { silent: true }, refetchInterval: 15_000 })

const s = computed(() => {
  const d = stats.data.value
  return { memory: d?.memory_bytes ?? 0, limit: d?.memory_limit_bytes ?? 0, entries: d?.entries ?? 0, hit: d?.hit_ratio ?? 0, rev: d?.catalog_rev ?? 0 }
})

const TARGETS: CacheTarget[] = ['all', 'catalog', 'playlists', 'epg', 'lines', 'geoip']
const picked = ref<CacheTarget[]>(['all'])
function toggle(target: CacheTarget, on: boolean) {
  if (target === 'all') picked.value = on ? ['all'] : []
  else picked.value = on ? [...picked.value.filter((x) => x !== 'all'), target] : picked.value.filter((x) => x !== target)
}
const name = (x: string) => t(`ops.settings.cache.targets.${x}`)

const flush = useMutation({
  mutationFn: () => settingsApi.flushCache(picked.value),
  onSuccess: (r) => {
    void stats.refetch()
    toast.success(t('ops.settings.cache.flushed', { what: r.flushed.map(name).join(', ') }))
  },
})
async function ask() {
  const ok = await confirm({
    title: t('ops.settings.cache.confirmTitle'),
    description: t('ops.settings.cache.confirmBody', { what: picked.value.map(name).join(', ') }),
    confirmText: t('ops.settings.cache.flush'),
  })
  if (ok) flush.mutate()
}
</script>

<template>
  <div class="flex flex-col gap-4">
    <QueryError v-if="stats.error.value" :error="stats.error.value" @retry="stats.refetch()" />
    <Skeleton v-else-if="!stats.data.value" class="h-36 rounded-xl" />
    <Card v-else>
      <CardHeader>
        <CardTitle>{{ t('ops.settings.cache.title') }}</CardTitle>
        <CardDescription>{{ t('ops.settings.cache.subtitle') }}</CardDescription>
      </CardHeader>
      <CardContent>
        <dl class="grid grid-cols-2 gap-x-6 gap-y-4 sm:grid-cols-4">
          <div class="col-span-2 sm:col-span-1">
            <dt class="text-xs text-muted-foreground">{{ t('ops.settings.cache.memory') }}</dt>
            <dd class="mt-1 flex flex-col gap-1">
              <span class="font-medium tabular">
                {{ fmt.bytes(s.memory) }}
                <template v-if="s.limit"> / {{ fmt.bytes(s.limit) }}</template>
              </span>
              <Meter
                v-if="s.limit"
                :value="s.memory / s.limit"
                :label="t('ops.settings.cache.memory')"
              />
            </dd>
          </div>
          <div>
            <dt class="text-xs text-muted-foreground">{{ t('ops.settings.cache.entries') }}</dt>
            <dd class="mt-1 font-medium tabular">{{ fmt.number(s.entries) }}</dd>
          </div>
          <div>
            <dt class="text-xs text-muted-foreground">{{ t('ops.settings.cache.hitRatio') }}</dt>
            <dd class="mt-1 font-medium tabular">{{ fmt.percent(s.hit) }}</dd>
          </div>
          <div>
            <dt class="text-xs text-muted-foreground">{{ t('ops.settings.cache.revision') }}</dt>
            <dd class="mt-1 font-medium tabular">{{ fmt.number(s.rev) }}</dd>
          </div>
        </dl>
      </CardContent>
    </Card>

    <Card>
      <CardHeader>
        <CardTitle>{{ t('ops.settings.cache.flushTitle') }}</CardTitle>
        <CardDescription>{{ t('ops.settings.cache.flushBody') }}</CardDescription>
      </CardHeader>
      <CardContent>
        <fieldset class="grid grid-cols-2 gap-3 sm:grid-cols-3">
          <legend class="sr-only">{{ t('ops.settings.cache.flushTitle') }}</legend>
          <label v-for="x in TARGETS" :key="x" class="flex min-h-10 cursor-pointer items-center gap-2 rounded-lg border px-3 text-sm has-[[data-state=checked]]:border-primary/40 has-[[data-state=checked]]:bg-accent/40">
            <Checkbox :model-value="picked.includes(x)" @update:model-value="(v) => toggle(x, v === true)" />
            {{ name(x) }}
          </label>
        </fieldset>
      </CardContent>
      <CardFooter class="mt-1 justify-end">
        <Button class="h-10 w-full sm:h-8 sm:w-auto" :disabled="!picked.length || flush.isPending.value" @click="ask"><Zap /> {{ t('ops.settings.cache.flush') }}</Button>
      </CardFooter>
    </Card>
  </div>
</template>
