<script setup lang="ts">
import { LoaderCircle, RefreshCw, TrendingUp } from '@lucide/vue'
import { useQuery, useQueryClient } from '@tanstack/vue-query'
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { toast } from 'vue-sonner'
import { errorMessage } from '@/api/errors'
import { pricingApi } from '@/api/pricing'
import type { Pricing } from '@/api/types'
import PageHeader from '@/components/common/PageHeader.vue'
import QueryError from '@/components/common/QueryError.vue'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { useFormat } from '@/composables/useFormat'
import PricingCosts from './PricingCosts.vue'
import PricingResults from './PricingResults.vue'

/** Tools > Pricing: what the owner pays, and what each plan costs and should sell for. */
const { t } = useI18n()
const fmt = useFormat()
const qc = useQueryClient()
const key = ['pricing']
const pricing = useQuery({ queryKey: key, queryFn: pricingApi.get, staleTime: 60_000 })
const p = computed(() => pricing.data.value)
const tab = ref<string | number>('prices')
watch(p, (v, old) => {
  if (v && !old && !v.configured) tab.value = 'costs'
  // Opening the page reads the news: the dot on the menu goes away, the list of changes stays.
  if (v?.unread) void pricingApi.seen().then(() => qc.setQueryData(['pricing', 'news'], { unread: false }), () => undefined)
}, { immediate: true })

const busy = ref(false)
async function recalculate() {
  busy.value = true
  try {
    qc.setQueryData(key, await pricingApi.recalculate())
    toast.success(t('pricing.recalculated'))
  } catch (e) {
    toast.error(errorMessage(e))
  } finally {
    busy.value = false
  }
}
function saved(v: Pricing) {
  qc.setQueryData(key, v)
  tab.value = 'prices'
  window.scrollTo({ top: 0 })
}
</script>

<template>
  <PageHeader :title="t('nav.pricing')" :description="t('pricing.subtitle')">
    <template v-if="p?.configured" #actions>
      <Button variant="outline" class="h-10 md:h-8" :disabled="busy" @click="recalculate">
        <LoaderCircle v-if="busy" class="animate-spin" aria-hidden="true" /><RefreshCw v-else /> {{ t('pricing.recalculate') }}
      </Button>
    </template>
  </PageHeader>

  <QueryError v-if="pricing.isError.value && !p" :error="pricing.error.value" @retry="pricing.refetch()" />
  <Skeleton v-else-if="!p" class="h-96 rounded-xl" />
  <template v-else>
    <div class="mb-4 flex flex-wrap items-center justify-between gap-3">
      <Tabs v-model="tab">
        <TabsList>
          <TabsTrigger value="prices" :disabled="!p.result">{{ t('pricing.tabPrices') }}</TabsTrigger>
          <TabsTrigger value="costs">{{ t('pricing.tabCosts') }}</TabsTrigger>
        </TabsList>
      </Tabs>
      <p v-if="p.at" class="text-[13px] text-muted-foreground">{{ t('pricing.updated', { when: fmt.relative(p.at) }) }}</p>
    </div>
    <div v-if="tab === 'prices' && p.changes.length" class="mb-4 rounded-xl border border-primary/25 bg-highlight p-4 text-highlight-foreground">
      <p class="flex items-center gap-2 text-sm font-semibold"><TrendingUp class="size-4" aria-hidden="true" /> {{ t('pricing.changed', { when: p.changed_at ? fmt.date(p.changed_at) : '' }) }}</p>
      <ul class="mt-2 grid gap-x-6 gap-y-1 text-sm sm:grid-cols-2 xl:grid-cols-3">
        <li v-for="c in p.changes.slice(0, 12)" :key="`${c.plan}${c.connections}`" class="flex justify-between gap-3">
          <span>{{ t(`pricing.plan.${c.plan}`) }}, {{ t('pricing.connections', { n: fmt.number(c.connections) }, c.connections) }}</span>
          <span class="tabular whitespace-nowrap">{{ fmt.number(c.from, { style: 'currency', currency: p.inputs.currency }) }} → <b>{{ fmt.number(c.to, { style: 'currency', currency: p.inputs.currency }) }}</b></span>
        </li>
      </ul>
    </div>
    <PricingResults v-if="tab === 'prices' && p.result" :result="p.result" :inputs="p.inputs" />
    <!-- Hidden, not removed: what was typed stays when the owner looks at the prices. -->
    <PricingCosts v-show="tab === 'costs'" :pricing="p" @saved="saved" />
  </template>
</template>
