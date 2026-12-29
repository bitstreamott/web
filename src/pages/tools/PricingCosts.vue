<script setup lang="ts">
import { LoaderCircle, Plus, Save, Trash2 } from '@lucide/vue'
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { toast } from 'vue-sonner'
import { errorMessage } from '@/api/errors'
import { pricingApi } from '@/api/pricing'
import type { Pricing, PricingInputs } from '@/api/types'
import { Button } from '@/components/ui/button'
import { Field, FieldDescription, FieldLabel } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { useFormat } from '@/composables/useFormat'
import EditorSection from '@/pages/content/shared/EditorSection.vue'
import FilterSelect from '@/pages/content/shared/FilterSelect.vue'
import { useEditorGuard } from '@/pages/content/shared/lib'

/** What the owner pays per month, and the profit wanted. */
const props = defineProps<{ pricing: Pricing }>()
const emit = defineEmits<{ saved: [Pricing] }>()
const { t } = useI18n()
const fmt = useFormat()

const copy = (v: PricingInputs) => ({ ...(JSON.parse(JSON.stringify(v)) as PricingInputs), sizesC: v.client_sizes.join(', '), sizesD: v.distributor_sizes.join(', ') })
const form = ref(copy(props.pricing.inputs))
const clean = ref(JSON.stringify(form.value))
const dirty = computed(() => JSON.stringify(form.value) !== clean.value)
function reset() {
  form.value = copy(props.pricing.inputs)
  clean.value = JSON.stringify(form.value)
}
watch(() => props.pricing.inputs, () => { if (!dirty.value) reset() })

const money = (n: number) => fmt.number(n, { style: 'currency', currency: form.value.currency })
const CURRENCIES = ['BRL', 'USD', 'EUR', 'GBP', 'ARS', 'BOB', 'CLP', 'COP', 'MXN', 'PEN', 'PYG', 'UYU']
const supplies = ['live', 'vod'] as const
const unit = (s: PricingInputs['live']) => (Number(s.connections) > 0 ? money(Number(s.price) / Number(s.connections)) : '')
const missing = computed(() => props.pricing.servers.filter((s) => !form.value.machines.some((m) => m.name === s.name)))
const groups = [
  { kind: 'app', title: 'apps' },
  { kind: 'extra', title: 'extras' },
] as const
type Cost = PricingInputs['costs'][number]
const perOptions = computed(() => ({
  app: (['pack', 'client', 'month'] as const).map((v) => ({ value: v, label: t(`pricing.apps.per.${v}`) })),
  extra: [{ value: 'month', label: t('pricing.perMonth') }, { value: 'client', label: t('pricing.perClient') }],
}))
/** What an app costs today per client that uses it, while the owner types. */
function appToday(c: Cost) {
  const using = Number(c.active) || props.pricing.clients
  const amount = Number(c.amount)
  if (!using || !amount) return ''
  const covers = Number(c.covers)
  if (c.per === 'pack' && !covers) return t('pricing.apps.ask')
  const month = c.per === 'client' ? amount * using : c.per === 'pack' ? amount * Math.max(1, using / covers) : amount
  const today = t('pricing.apps.today', { price: money(month / using), n: fmt.number(using), total: money(month) }, using)
  if (c.per !== 'pack') return today
  return `${today} ${using > covers ? t('pricing.apps.over', { n: fmt.number(using - covers) }, using - covers) : t('pricing.apps.room', { n: fmt.number(covers - using), price: money(amount / covers) }, covers - using)}`
}

// Empty number fields count as 0.
const list = (s: string) => [...new Set(s.split(/[\s,;]+/).filter(Boolean).map(Number))].sort((a, b) => a - b)
const num = (v: unknown) => Number(v) || 0
const busy = ref(false)
const failed = ref('')
async function save() {
  if (busy.value) return
  busy.value = true
  failed.value = ''
  const { sizesC, sizesD, ...f } = form.value
  const supply = (s: PricingInputs['live']) => ({ ...s, price: num(s.price), connections: num(s.connections) })
  try {
    const v = await pricingApi.save({
      ...f,
      live: supply(f.live), vod: supply(f.vod),
      machines: f.machines.map((m) => ({ name: m.name, cost: num(m.cost), mbps: num(m.mbps) })),
      costs: f.costs.map((c) => ({ ...c, amount: num(c.amount), covers: c.per === 'pack' ? num(c.covers) : 0, active: num(c.active) })),
      traffic: { ...f.traffic, price_tb: num(f.traffic.price_tb), free_tb: num(f.traffic.free_tb) },
      use_live: num(f.use_live), use_vod: num(f.use_vod), min_use: num(f.min_use), expected_clients: num(f.expected_clients),
      margin_clients: num(f.margin_clients), margin_distributors: num(f.margin_distributors), fee: num(f.fee),
      client_sizes: list(sizesC), distributor_sizes: list(sizesD),
    })
    form.value = copy(v.inputs)
    clean.value = JSON.stringify(form.value)
    toast.success(t('pricing.saved'))
    emit('saved', v)
  } catch (e) {
    failed.value = errorMessage(e)
  } finally {
    busy.value = false
  }
}
useEditorGuard(dirty, save)
</script>

<template>
  <form class="flex max-w-4xl flex-col gap-4" autocomplete="off" novalidate @submit.prevent="save">
    <EditorSection v-for="k in supplies" :id="`cost-${k}`" :key="k" :title="t(`pricing.${k}.title`)" :description="t(`pricing.${k}.hint`)">
      <Tabs v-model="form[k].mode">
        <TabsList>
          <TabsTrigger value="unit">{{ t('pricing.modeUnit') }}</TabsTrigger>
          <TabsTrigger value="pack">{{ t('pricing.modePack') }}</TabsTrigger>
        </TabsList>
      </Tabs>
      <div class="grid items-start gap-4 sm:grid-cols-2">
        <Field>
          <FieldLabel :for="`${k}-price`">{{ t(form[k].mode === 'pack' ? 'pricing.packPrice' : 'pricing.unitPrice') }}</FieldLabel>
          <Input :id="`${k}-price`" v-model="form[k].price" type="number" inputmode="decimal" min="0" step="any" />
        </Field>
        <Field v-if="form[k].mode === 'pack'">
          <FieldLabel :for="`${k}-conns`">{{ t('pricing.packConnections') }}</FieldLabel>
          <Input :id="`${k}-conns`" v-model="form[k].connections" type="number" inputmode="numeric" min="1" />
          <FieldDescription v-if="unit(form[k])">{{ t('pricing.packUnit', { price: unit(form[k]) }) }}</FieldDescription>
        </Field>
        <Field v-if="k === 'live'">
          <FieldLabel>{{ t('pricing.counts') }}</FieldLabel>
          <FilterSelect :model-value="form.live.per_viewer ? 'viewer' : 'channel'" block required :label="t('pricing.counts')" :options="[{ value: 'channel', label: t('pricing.countChannel') }, { value: 'viewer', label: t('pricing.countViewer') }]" @update:model-value="form.live.per_viewer = $event === 'viewer'" />
          <FieldDescription>{{ t('pricing.countsHint') }}</FieldDescription>
        </Field>
        <Field v-else>
          <FieldLabel>{{ t('pricing.delivery') }}</FieldLabel>
          <FilterSelect v-model="form.delivery" block required :label="t('pricing.delivery')" :options="(['auto', 'stream', 'source'] as const).map((v) => ({ value: v, label: t(`pricing.deliveryOption.${v}`) }))" />
          <FieldDescription>{{ t('pricing.deliveryHint') }}</FieldDescription>
        </Field>
      </div>
    </EditorSection>

    <EditorSection id="cost-machines" :title="t('pricing.machines.title')" :description="t('pricing.machines.hint')">
      <div v-for="(m, i) in form.machines" :key="i" class="grid grid-cols-2 items-end gap-3 border-b pb-4 last-of-type:border-0 sm:grid-cols-[minmax(0,1fr)_9rem_9rem_auto]">
        <Field class="max-sm:col-span-2"><FieldLabel :for="`m-${i}-n`">{{ t('pricing.name') }}</FieldLabel><Input :id="`m-${i}-n`" v-model="m.name" maxlength="100" /></Field>
        <Field><FieldLabel :for="`m-${i}-c`">{{ t('pricing.perMonthCost') }}</FieldLabel><Input :id="`m-${i}-c`" v-model="m.cost" type="number" inputmode="decimal" min="0" step="any" /></Field>
        <Field><FieldLabel :for="`m-${i}-p`">{{ t('pricing.port') }}</FieldLabel><Input :id="`m-${i}-p`" v-model="m.mbps" type="number" inputmode="numeric" min="1" /></Field>
        <Button type="button" variant="ghost" size="icon" class="max-sm:col-span-2 max-sm:justify-self-end" :aria-label="t('common.delete')" @click="form.machines.splice(i, 1)"><Trash2 /></Button>
      </div>
      <div class="flex flex-wrap gap-2">
        <Button type="button" variant="outline" @click="form.machines.push({ name: '', cost: 0, mbps: 1000 })"><Plus /> {{ t('pricing.machines.add') }}</Button>
        <Button v-if="missing.length" type="button" variant="ghost" @click="form.machines.push(...missing.map((s) => ({ name: s.name, cost: 0, mbps: s.mbps || 1000 })))">{{ t('pricing.machines.import', { n: missing.length }, missing.length) }}</Button>
      </div>
    </EditorSection>

    <EditorSection v-for="g in groups" :id="`cost-${g.title}`" :key="g.kind" :title="t(`pricing.${g.title}.title`)" :description="t(`pricing.${g.title}.hint`)">
      <template v-for="(c, i) in form.costs" :key="i">
        <div v-if="c.kind === g.kind" class="grid grid-cols-2 items-end gap-3 sm:grid-cols-[minmax(0,1fr)_8rem_17rem_auto]">
          <Field class="max-sm:col-span-2"><FieldLabel :for="`c-${i}-n`">{{ t('pricing.name') }}</FieldLabel><Input :id="`c-${i}-n`" v-model="c.name" maxlength="100" /></Field>
          <Field><FieldLabel :for="`c-${i}-a`">{{ t('pricing.amount') }}</FieldLabel><Input :id="`c-${i}-a`" v-model="c.amount" type="number" inputmode="decimal" min="0" step="any" /></Field>
          <Field><FieldLabel>{{ t('pricing.charged') }}</FieldLabel><FilterSelect v-model="c.per" block required :label="t('pricing.charged')" :options="perOptions[g.kind]" /></Field>
          <Button type="button" variant="ghost" size="icon" class="max-sm:col-span-2 max-sm:justify-self-end" :aria-label="t('common.delete')" @click="form.costs.splice(i, 1)"><Trash2 /></Button>
          <template v-if="g.kind === 'app'">
            <div class="col-span-full grid items-start gap-3 border-b pb-4 sm:grid-cols-2">
              <Field v-if="c.per === 'pack'"><FieldLabel :for="`c-${i}-v`">{{ t('pricing.apps.covers') }}</FieldLabel><Input :id="`c-${i}-v`" v-model="c.covers" type="number" inputmode="numeric" min="1" /></Field>
              <Field><FieldLabel :for="`c-${i}-u`">{{ t('pricing.apps.active') }}</FieldLabel><Input :id="`c-${i}-u`" v-model="c.active" type="number" inputmode="numeric" min="0" /><FieldDescription>{{ t('pricing.apps.activeHint', { n: fmt.number(pricing.clients) }, pricing.clients) }}</FieldDescription></Field>
              <p v-if="appToday(c)" class="text-sm font-medium sm:col-span-2" aria-live="polite">{{ appToday(c) }}</p>
            </div>
          </template>
        </div>
      </template>
      <div><Button type="button" variant="outline" @click="form.costs.push({ name: '', kind: g.kind, amount: 0, per: g.kind === 'app' ? 'pack' : 'month', covers: 0, active: 0 })"><Plus /> {{ t(`pricing.${g.title}.add`) }}</Button></div>
    </EditorSection>

    <EditorSection id="cost-traffic" :title="t('pricing.traffic.title')" :description="t('pricing.traffic.hint')">
      <div class="grid items-start gap-4 sm:grid-cols-3">
        <Field><FieldLabel for="tb-price">{{ t('pricing.traffic.price') }}</FieldLabel><Input id="tb-price" v-model="form.traffic.price_tb" type="number" inputmode="decimal" min="0" step="any" /></Field>
        <Field><FieldLabel for="tb-free">{{ t('pricing.traffic.free') }}</FieldLabel><Input id="tb-free" v-model="form.traffic.free_tb" type="number" inputmode="decimal" min="0" step="any" /></Field>
        <Field><FieldLabel>{{ t('pricing.traffic.scope') }}</FieldLabel><FilterSelect v-model="form.traffic.scope" block required :label="t('pricing.traffic.scope')" :options="[{ value: 'vod', label: t('pricing.traffic.vod') }, { value: 'all', label: t('pricing.traffic.all') }]" /></Field>
      </div>
    </EditorSection>

    <EditorSection id="cost-profit" :title="t('pricing.profit.title')" :description="t('pricing.profit.hint')">
      <div class="grid items-start gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Field><FieldLabel for="p-c">{{ t('pricing.profit.clients') }}</FieldLabel><Input id="p-c" v-model="form.margin_clients" type="number" inputmode="decimal" min="0" max="95" /></Field>
        <Field><FieldLabel for="p-d">{{ t('pricing.profit.distributors') }}</FieldLabel><Input id="p-d" v-model="form.margin_distributors" type="number" inputmode="decimal" min="0" max="95" /></Field>
        <Field><FieldLabel for="p-f">{{ t('pricing.profit.fee') }}</FieldLabel><Input id="p-f" v-model="form.fee" type="number" inputmode="decimal" min="0" max="50" step="any" /></Field>
        <Field><FieldLabel>{{ t('pricing.profit.currency') }}</FieldLabel><FilterSelect v-model="form.currency" block required :label="t('pricing.profit.currency')" :options="CURRENCIES.map((c) => ({ value: c, label: c }))" /></Field>
      </div>
      <div class="grid items-start gap-4 sm:grid-cols-2">
        <Field><FieldLabel for="s-c">{{ t('pricing.profit.sizesClients') }}</FieldLabel><Input id="s-c" v-model="form.sizesC" /></Field>
        <Field><FieldLabel for="s-d">{{ t('pricing.profit.sizesDistributors') }}</FieldLabel><Input id="s-d" v-model="form.sizesD" /></Field>
      </div>
    </EditorSection>

    <EditorSection id="cost-use" :title="t('pricing.use.title')" :description="t('pricing.use.hint')">
      <div class="grid items-start gap-4 sm:grid-cols-2">
        <Field><FieldLabel for="u-m">{{ t('pricing.use.min') }}</FieldLabel><Input id="u-m" v-model="form.min_use" type="number" inputmode="decimal" min="1" max="100" /><FieldDescription>{{ t('pricing.use.minHint') }}</FieldDescription></Field>
        <Field><FieldLabel for="u-e">{{ t('pricing.use.expected') }}</FieldLabel><Input id="u-e" v-model="form.expected_clients" type="number" inputmode="numeric" min="0" /><FieldDescription>{{ t('pricing.use.expectedHint') }}</FieldDescription></Field>
        <Field><FieldLabel for="u-l">{{ t('pricing.use.live') }}</FieldLabel><Input id="u-l" v-model="form.use_live" type="number" inputmode="decimal" min="0" max="100" /></Field>
        <Field><FieldLabel for="u-v">{{ t('pricing.use.vod') }}</FieldLabel><Input id="u-v" v-model="form.use_vod" type="number" inputmode="decimal" min="0" max="100" /></Field>
      </div>
    </EditorSection>

    <div class="sticky bottom-0 z-10 flex flex-wrap items-center justify-end gap-3 border-t bg-background/95 py-3">
      <p v-if="failed" role="alert" class="mr-auto text-sm text-destructive">{{ failed }}</p>
      <Button v-if="dirty" type="button" variant="ghost" size="lg" @click="reset">{{ t('common.cancel') }}</Button>
      <Button type="submit" size="lg" :disabled="busy"><LoaderCircle v-if="busy" class="animate-spin" aria-hidden="true" /><Save v-else /> {{ t('pricing.save') }}</Button>
    </div>
  </form>
</template>
