<script setup lang="ts">
import { LoaderCircle } from '@lucide/vue'
import { useQuery, useQueryClient } from '@tanstack/vue-query'
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { toast } from 'vue-sonner'
import { errorMessage } from '@/api/errors'
import { vodAccountsApi } from '@/api/vodAccounts'
import type { VodPool } from '@/api/types'
import ResponsiveDialog from '@/components/common/ResponsiveDialog.vue'
import { Button } from '@/components/ui/button'
import { Field, FieldDescription, FieldLabel } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { Skeleton } from '@/components/ui/skeleton'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { useFormat } from '@/composables/useFormat'
import FilterSelect from '@/pages/content/shared/FilterSelect.vue'

/** Starts a provider (address and first login, taken from the catalog or typed), or changes the rule of one. */
const props = defineProps<{ pool?: VodPool; taken?: string[] }>()
const open = defineModel<boolean>('open', { default: false })
const { t } = useI18n()
const fmt = useFormat()
const qc = useQueryClient()

const sources = useQuery({ queryKey: ['vod-accounts', 'sources'], queryFn: vodAccountsApi.sources, enabled: () => open.value && !props.pool, staleTime: 60_000 })
const found = computed(() => (sources.data.value ?? []).filter((s) => !props.taken?.includes(s.dns)))
const OTHER = '-'
const picked = ref('')
const dns = ref('')
const username = ref('')
const password = ref('')
const mode = ref<'count' | 'percent'>('count')
const value = ref<number | string>(50)
const minutes = ref<number | string>(1)
const failed = ref('')
const busy = ref(false)
watch(open, (o) => {
  if (!o) return
  picked.value = dns.value = username.value = password.value = failed.value = ''
  mode.value = props.pool?.reserve_mode ?? 'count'
  value.value = props.pool?.reserve_value ?? 50
  minutes.value = props.pool?.check_minutes ?? 1
})
// The most used address and login come chosen.
watch([found, open, () => sources.isSuccess.value], () => {
  if (open.value && !props.pool && sources.isSuccess.value && !picked.value) picked.value = found.value[0]?.dns ?? OTHER
}, { immediate: true })
const source = computed(() => found.value.find((s) => s.dns === picked.value))
watch(source, (s) => (username.value = s?.logins[0]?.username ?? ''))
const dnsOptions = computed(() => [
  ...found.value.map((s) => ({ value: s.dns, label: t('tools.vodAccounts.titles', { name: s.dns, n: fmt.number(s.titles) }) })),
  { value: OTHER, label: t('tools.vodAccounts.other') },
])
const userOptions = computed(() => (source.value?.logins ?? []).map((l) => ({ value: l.username, label: t('tools.vodAccounts.titles', { name: l.username, n: fmt.number(l.titles) }) })))
const setMode = (m: string | number) => {
  mode.value = m as 'count' | 'percent'
  value.value = m === 'percent' ? 5 : 50
}

const int = (v: number | string) => (String(v).trim() === '' ? NaN : Number(v))
const ok = computed(() => {
  const n = int(value.value)
  const m = int(minutes.value)
  const rule = Number.isInteger(n) && n >= 0 && n <= (mode.value === 'percent' ? 100 : 100_000) && Number.isInteger(m) && m >= 1 && m <= 60
  return rule && (Boolean(props.pool) || (source.value ? Boolean(username.value) : Boolean(dns.value.trim() && username.value.trim() && password.value)))
})
async function submit() {
  if (busy.value || !ok.value) return
  busy.value = true
  failed.value = ''
  const rule = { reserve_mode: mode.value, reserve_value: int(value.value), check_minutes: int(minutes.value) }
  try {
    if (props.pool) await vodAccountsApi.update(props.pool.id, rule)
    else if (source.value) await vodAccountsApi.create({ dns: source.value.dns, username: username.value, ...rule })
    else await vodAccountsApi.create({ dns: dns.value.trim(), username: username.value.trim(), password: password.value, ...rule })
    toast.success(t(props.pool ? 'tools.vodAccounts.ruleSaved' : 'tools.vodAccounts.created'))
    open.value = false
    void qc.invalidateQueries({ queryKey: ['vod-accounts'] })
  } catch (e) {
    failed.value = errorMessage(e)
  } finally {
    busy.value = false
  }
}
const id = computed(() => `vod-pool-${props.pool?.id ?? 'new'}`)
</script>

<template>
  <ResponsiveDialog v-model:open="open" class="sm:max-w-lg" :title="t(pool ? 'tools.vodAccounts.ruleTitle' : 'tools.vodAccounts.add')" :description="pool ? pool.dns : t('tools.vodAccounts.addText')">
    <form :id="id" class="flex flex-col gap-5 pb-2" autocomplete="off" novalidate @submit.prevent="submit">
      <template v-if="!pool">
        <Skeleton v-if="sources.isPending.value" class="h-24 rounded-lg" />
        <template v-else>
          <Field v-if="found.length">
            <FieldLabel>{{ t('tools.vodAccounts.dns') }}</FieldLabel>
            <FilterSelect v-model="picked" block required :label="t('tools.vodAccounts.dns')" :options="dnsOptions" />
          </Field>
          <Field v-if="source">
            <FieldLabel>{{ t('tools.vodAccounts.first') }}</FieldLabel>
            <FilterSelect v-model="username" block required :label="t('tools.vodAccounts.username')" :options="userOptions" />
            <FieldDescription>{{ t('tools.vodAccounts.firstHint') }}</FieldDescription>
          </Field>
          <template v-else>
            <Field>
              <FieldLabel :for="`${id}-dns`">{{ t('tools.vodAccounts.dns') }}</FieldLabel>
              <Input :id="`${id}-dns`" v-model="dns" placeholder="http://vod.example.com:80" autocapitalize="none" spellcheck="false" />
            </Field>
            <div class="grid gap-4 sm:grid-cols-2">
              <Field>
                <FieldLabel :for="`${id}-user`">{{ t('tools.vodAccounts.username') }}</FieldLabel>
                <Input :id="`${id}-user`" v-model="username" autocomplete="off" autocapitalize="none" spellcheck="false" />
              </Field>
              <Field>
                <FieldLabel :for="`${id}-pass`">{{ t('tools.vodAccounts.passwordLabel') }}</FieldLabel>
                <Input :id="`${id}-pass`" v-model="password" autocomplete="off" autocapitalize="none" spellcheck="false" />
              </Field>
            </div>
          </template>
        </template>
      </template>
      <Field>
        <FieldLabel :for="`${id}-value`">{{ t('tools.vodAccounts.when') }}</FieldLabel>
        <div class="flex items-center gap-3">
          <Input :id="`${id}-value`" v-model="value" type="number" inputmode="numeric" min="0" :max="mode === 'percent' ? 100 : 100000" class="w-28" />
          <Tabs :model-value="mode" @update:model-value="setMode">
            <TabsList>
              <TabsTrigger value="count">{{ t('tools.vodAccounts.connections') }}</TabsTrigger>
              <TabsTrigger value="percent">{{ t('tools.vodAccounts.percent') }}</TabsTrigger>
            </TabsList>
          </Tabs>
        </div>
        <FieldDescription>{{ t('tools.vodAccounts.whenHint') }}</FieldDescription>
      </Field>
      <Field>
        <FieldLabel :for="`${id}-min`">{{ t('tools.vodAccounts.interval') }}</FieldLabel>
        <Input :id="`${id}-min`" v-model="minutes" type="number" inputmode="numeric" min="1" max="60" class="!w-28" />
        <FieldDescription>{{ t('tools.vodAccounts.intervalHint') }}</FieldDescription>
      </Field>
      <p v-if="failed" role="alert" class="text-sm text-destructive">{{ failed }}</p>
    </form>
    <template #footer>
      <Button variant="outline" size="lg" @click="open = false">{{ t('common.cancel') }}</Button>
      <Button type="submit" :form="id" size="lg" :disabled="busy || !ok"><LoaderCircle v-if="busy" class="animate-spin" aria-hidden="true" /> {{ t(pool ? 'common.save' : 'tools.vodAccounts.start') }}</Button>
    </template>
  </ResponsiveDialog>
</template>
