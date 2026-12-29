<script setup lang="ts">
import { Activity, Server, Tag, Wallet, UserRound } from '@lucide/vue'
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { RouterLink } from 'vue-router'
import type { PricingInputs, PricingResult } from '@/api/types'
import StatCard from '@/components/common/StatCard.vue'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { useFormat } from '@/composables/useFormat'

const props = defineProps<{ result: PricingResult; inputs: PricingInputs }>()
const { t } = useI18n()
const fmt = useFormat()
const r = computed(() => props.result)
const money = (n: number) => fmt.number(n, { style: 'currency', currency: props.inputs.currency })
const profit = (price: number, cost: number) => money(price * (1 - props.inputs.fee / 100) - cost)
const count = (n: number) => fmt.number(Math.round(n))

const tiles = computed(() => [
  { icon: Tag, label: t('pricing.tile.price'), value: money(r.value.price_client), hint: t('pricing.tile.priceHint'), highlight: true },
  { icon: UserRound, label: t('pricing.tile.cost'), value: money(r.value.cost_client), hint: t('pricing.tile.costHint', { n: count(r.value.clients) }, r.value.clients) },
  { icon: Wallet, label: t('pricing.tile.total'), value: money(r.value.total), hint: t('pricing.perMonth') },
  { icon: Activity, label: t('pricing.tile.peak'), value: count(r.value.peak_live + r.value.peak_vod), hint: t('pricing.tile.peakHint', { live: count(r.value.peak_live), vod: count(r.value.peak_vod) }) },
])
const service = ref<string | number>('live')
const offers = computed(() => r.value.distributors.map((d) => ({ n: d.connections, ...d[service.value as 'live' | 'vod' | 'both'] })))
const groups = computed(() => (['single', 'multi', 'distributors'] as const).map((id) => ({ id, ...r.value.basis[id] })))
/** Share of a plan its price pays for: the own peak of the accounts, never under the minimum. */
const usePct = () => fmt.percent(Math.min(1, Math.max(props.inputs.min_use / 100, r.value.basis.distributors.account)), 0)
const best = computed(() => (r.value.vod_stream === r.value.vod_source ? '' : r.value.vod_stream < r.value.vod_source ? 'stream' : 'source'))
</script>

<template>
  <div class="flex flex-col gap-4">
    <p v-if="r.assumed" class="rounded-xl border border-warning/40 bg-warning/10 p-4 text-sm">{{ t('pricing.assumed', { n: r.clients }) }}</p>
    <p v-if="r.new_machines" class="flex items-center gap-2 rounded-xl border border-warning/40 bg-warning/10 p-4 text-sm">
      <Server class="size-4 shrink-0" aria-hidden="true" /> {{ t('pricing.needMachines', { n: r.new_machines, need: count(r.mbps), have: count(r.capacity) }, r.new_machines) }}
    </p>
    <div class="grid gap-4 sm:grid-cols-2 xl:grid-cols-4"><StatCard v-for="x in tiles" :key="x.label" v-bind="x" /></div>

    <div class="grid items-start gap-4 xl:grid-cols-2">
      <Card>
        <CardHeader><CardTitle>{{ t('pricing.clients.title') }}</CardTitle><CardDescription>{{ t('pricing.clients.hint', { n: fmt.percent(inputs.min_use / 100, 0) }) }}</CardDescription></CardHeader>
        <CardContent>
          <Table>
            <TableHeader><TableRow>
              <TableHead>{{ t('pricing.col.plan') }}</TableHead><TableHead class="text-end">{{ t('pricing.col.service') }}</TableHead><TableHead class="text-end">{{ t('pricing.col.apps') }}</TableHead><TableHead class="text-end">{{ t('pricing.col.cost') }}</TableHead>
              <TableHead class="text-end">{{ t('pricing.col.price') }}</TableHead><TableHead class="text-end">{{ t('pricing.col.profit') }}</TableHead>
            </TableRow></TableHeader>
            <TableBody>
              <TableRow v-for="x in r.plans" :key="x.connections">
                <TableCell>{{ t('pricing.connections', { n: fmt.number(x.connections) }, x.connections) }}</TableCell>
                <TableCell class="text-end text-muted-foreground tabular">{{ money(x.service) }}</TableCell>
                <TableCell class="text-end text-muted-foreground tabular">{{ money(x.per_client) }}</TableCell>
                <TableCell class="text-end tabular">{{ money(x.cost) }}</TableCell>
                <TableCell class="text-end font-semibold tabular">{{ money(x.price) }}</TableCell>
                <TableCell class="text-end text-muted-foreground tabular">{{ profit(x.price, x.cost) }}</TableCell>
              </TableRow>
            </TableBody>
          </Table>
        </CardContent>
      </Card>
      <Card>
        <CardHeader><CardTitle>{{ t('pricing.bill.title') }}</CardTitle><CardDescription>{{ t('pricing.bill.hint') }}</CardDescription></CardHeader>
        <CardContent>
          <dl class="divide-y text-sm">
            <div v-for="x in r.monthly" :key="x.code" class="flex items-center justify-between gap-4 py-2.5">
              <dt>{{ t(`pricing.bill.${x.code}`) }}</dt>
              <dd class="tabular"><b class="font-semibold">{{ money(x.amount) }}</b> <span class="ms-2 inline-block w-10 text-end text-muted-foreground">{{ fmt.percent(x.amount / r.total, 0) }}</span></dd>
            </div>
            <div class="flex justify-between gap-4 py-2.5 text-muted-foreground"><dt>{{ t('pricing.bill.liveOne') }}</dt><dd class="tabular">{{ money(r.live_connection) }}</dd></div>
            <div class="flex justify-between gap-4 py-2.5 text-muted-foreground"><dt>{{ t('pricing.bill.vodOne') }}</dt><dd class="tabular">{{ money(r.vod_connection) }}</dd></div>
          </dl>
        </CardContent>
      </Card>
    </div>

    <Card v-if="r.apps.length">
      <CardHeader><CardTitle>{{ t('pricing.apps.title') }}</CardTitle><CardDescription>{{ t('pricing.apps.resultHint') }}</CardDescription></CardHeader>
      <CardContent>
        <Table>
          <TableHeader><TableRow>
            <TableHead>{{ t('pricing.name') }}</TableHead><TableHead class="text-end">{{ t('pricing.perMonthCost') }}</TableHead>
            <TableHead class="text-end">{{ t('pricing.apps.clients') }}</TableHead><TableHead class="text-end">{{ t('pricing.apps.each') }}</TableHead>
          </TableRow></TableHeader>
          <TableBody>
            <TableRow v-for="(x, i) in r.apps" :key="i">
              <TableCell>{{ x.name || '#' + (i + 1) }}</TableCell>
              <TableCell class="text-end tabular">{{ money(x.amount) }}</TableCell>
              <TableCell :class="['text-end tabular', x.covers > 0 && x.clients > x.covers && 'text-destructive']">{{ x.covers ? t('usage.of', { n: fmt.number(x.clients), total: fmt.number(x.covers) }) : fmt.number(x.clients) }}</TableCell>
              <TableCell class="text-end font-semibold tabular">{{ money(x.per_client) }}</TableCell>
            </TableRow>
          </TableBody>
        </Table>
      </CardContent>
    </Card>

    <Card>
      <CardHeader><CardTitle>{{ t('pricing.dist.title') }}</CardTitle><CardDescription>{{ t('pricing.dist.hint', { n: usePct() }) }}</CardDescription></CardHeader>
      <CardContent>
        <Tabs v-model="service" class="mb-3"><TabsList>
          <TabsTrigger v-for="s in ['live', 'vod', 'both']" :key="s" :value="s">{{ t(`pricing.plan.${s}`) }}</TabsTrigger>
        </TabsList></Tabs>
        <Table>
          <TableHeader><TableRow>
            <TableHead>{{ t('pricing.col.plan') }}</TableHead><TableHead class="text-end">{{ t('pricing.col.use') }}</TableHead>
            <TableHead class="text-end">{{ t('pricing.col.cost') }}</TableHead><TableHead class="text-end">{{ t('pricing.col.price') }}</TableHead>
            <TableHead class="text-end">{{ t('pricing.col.each') }}</TableHead><TableHead class="text-end">{{ t('pricing.col.full') }}</TableHead><TableHead>{{ t('pricing.col.buy') }}</TableHead>
          </TableRow></TableHeader>
          <TableBody>
            <TableRow v-for="x in offers" :key="x.n">
              <TableCell class="whitespace-nowrap">{{ t('pricing.connections', { n: fmt.number(x.n) }, x.n) }}</TableCell>
              <TableCell class="text-end tabular">{{ count(x.use) }}</TableCell>
              <TableCell class="text-end tabular">{{ money(x.cost) }}</TableCell>
              <TableCell class="text-end font-semibold tabular">{{ money(x.price) }}</TableCell>
              <TableCell class="text-end text-muted-foreground tabular">{{ money(x.price / x.n) }}</TableCell>
              <TableCell :class="['text-end tabular', x.full_cost > x.price ? 'text-destructive' : 'text-muted-foreground']">{{ money(x.full_cost) }}</TableCell>
              <TableCell class="text-[13px] text-muted-foreground">
                <span v-if="x.new_machines" class="block whitespace-nowrap">{{ t('pricing.machinesN', { n: fmt.number(x.new_machines) }, x.new_machines) }}</span>
                <span v-if="x.new_vod" class="block whitespace-nowrap">{{ t('pricing.vodN', { n: fmt.number(x.new_vod) }, x.new_vod) }}</span>
              </TableCell>
            </TableRow>
          </TableBody>
        </Table>
        <p class="mt-3 text-[13px] text-muted-foreground">{{ t('pricing.dist.full') }}</p>
      </CardContent>
    </Card>

    <Card v-if="r.accounts.length">
      <CardHeader><CardTitle>{{ t('pricing.accounts.title') }}</CardTitle><CardDescription>{{ t('pricing.accounts.hint', { n: fmt.percent(inputs.min_use / 100, 0) }) }}</CardDescription></CardHeader>
      <CardContent>
        <Table>
          <TableHeader><TableRow>
            <TableHead>{{ t('pricing.accounts.name') }}</TableHead><TableHead class="text-end">{{ t('pricing.accounts.bought') }}</TableHead>
            <TableHead class="text-end">{{ t('pricing.accounts.peak') }}</TableHead><TableHead class="text-end">{{ t('pricing.accounts.users') }}</TableHead>
            <TableHead class="text-end">{{ t('pricing.col.cost') }}</TableHead><TableHead class="text-end">{{ t('pricing.col.price') }}</TableHead>
          </TableRow></TableHeader>
          <TableBody>
            <TableRow v-for="x in r.accounts" :key="x.line_id">
              <TableCell><RouterLink :to="`/lines/${x.line_id}?tab=usage`" class="font-medium hover:underline">{{ x.username }}</RouterLink></TableCell>
              <TableCell class="text-end tabular">{{ fmt.number(x.connections) }}</TableCell>
              <TableCell class="text-end tabular whitespace-nowrap">
                {{ count(x.live + x.vod) }} ({{ fmt.percent((x.live + x.vod) / x.connections, 0) }})
                <span class="block text-[13px] text-muted-foreground">{{ x.measured ? t('pricing.tile.peakHint', { live: count(x.live), vod: count(x.vod) }) : t('pricing.accounts.none') }}</span>
              </TableCell>
              <TableCell class="text-end tabular">{{ x.measured ? fmt.number(x.users) : '' }}</TableCell>
              <TableCell class="text-end tabular">{{ money(x.cost) }}</TableCell>
              <TableCell class="text-end font-semibold tabular">{{ money(x.price) }}</TableCell>
            </TableRow>
          </TableBody>
        </Table>
      </CardContent>
    </Card>

    <div class="grid items-start gap-4 xl:grid-cols-2">
      <Card>
        <CardHeader><CardTitle>{{ t('pricing.compare.title') }}</CardTitle><CardDescription>{{ t('pricing.compare.hint') }}</CardDescription></CardHeader>
        <CardContent class="grid gap-3 sm:grid-cols-2">
          <div v-for="k in (['stream', 'source'] as const)" :key="k" class="rounded-lg border p-4">
            <p class="flex items-center justify-between gap-2 text-sm font-medium">{{ t(`pricing.compare.${k}`) }} <Badge v-if="best === k" variant="success">{{ t('pricing.compare.cheaper') }}</Badge></p>
            <p class="mt-2 text-2xl font-bold tabular">{{ money(k === 'stream' ? r.vod_stream : r.vod_source) }}</p>
            <p class="mt-1 text-[13px] text-muted-foreground">{{ t(`pricing.compare.${k}Hint`) }}</p>
          </div>
        </CardContent>
      </Card>
      <Card>
        <CardHeader><CardTitle>{{ t('pricing.basis.title') }}</CardTitle><CardDescription>{{ t('pricing.basis.hint', { n: r.basis.days }, r.basis.days) }}</CardDescription></CardHeader>
        <CardContent>
          <dl class="divide-y text-sm">
            <div v-for="g in groups" :key="g.id" class="flex justify-between gap-4 py-2.5">
              <dt>{{ t(`pricing.basis.${g.id}`) }}<span class="block text-[13px] text-muted-foreground">{{ t('pricing.basis.sold', { n: fmt.number(g.sold), lines: fmt.number(g.lines) }) }}</span></dt>
              <dd class="text-end tabular">{{ t('pricing.basis.use', { live: fmt.percent(g.use.live, 0), vod: fmt.percent(g.use.vod, 0) }) }}<span v-if="g.account" class="block text-[13px] text-muted-foreground">{{ t('pricing.basis.account', { n: fmt.percent(g.account, 0) }) }}</span><span v-if="!g.measured" class="block text-[13px] text-muted-foreground">{{ t('pricing.basis.typical') }}</span></dd>
            </div>
            <div class="flex justify-between gap-4 py-2.5"><dt>{{ t('pricing.basis.mbps') }}</dt><dd class="text-end tabular">{{ t('pricing.basis.mbpsValue', { need: count(r.mbps), have: count(r.capacity) }) }}</dd></div>
            <div class="flex justify-between gap-4 py-2.5"><dt>{{ t('pricing.basis.tb') }}</dt><dd class="text-end tabular">{{ t('pricing.basis.tbValue', { live: fmt.number(r.basis.live_tb, { maximumFractionDigits: 1 }), vod: fmt.number(r.basis.vod_tb, { maximumFractionDigits: 1 }) }) }}</dd></div>
            <div class="flex justify-between gap-4 py-2.5"><dt>{{ t('pricing.basis.streamed') }}</dt><dd class="tabular">{{ fmt.percent(r.basis.streamed, 0) }}</dd></div>
          </dl>
        </CardContent>
      </Card>
    </div>
  </div>
</template>
