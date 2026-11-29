<script setup lang="ts">
import { Globe, RefreshCw, Search } from '@lucide/vue'
import { useMutation, useQuery, useQueryClient } from '@tanstack/vue-query'
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { toast } from 'vue-sonner'
import { settingsApi } from '@/api/ops'
import type { GeoIPStatus } from '@/api/types'
import CountryFlag from '@/components/common/CountryFlag.vue'
import QueryError from '@/components/common/QueryError.vue'
import SkeletonForm from '@/components/common/skeletons/SkeletonForm.vue'
import { Button } from '@/components/ui/button'
import { Card, CardAction, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { useFormat } from '@/composables/useFormat'

const { t } = useI18n()
const fmt = useFormat()
const qc = useQueryClient()
const q = useQuery({
  queryKey: ['geoip'],
  queryFn: settingsApi.geoip,
  meta: { silent: true },
  // Updates run in the background: poll until they finish.
  refetchInterval: (query) => (query.state.data?.updating ? 2000 : false),
})
const st = computed(() => q.data.value)
const set = (s: GeoIPStatus) => qc.setQueryData(['geoip'], s)

// Toast when a background update we watched finishes.
watch(
  () => st.value?.updating,
  (now, before) => {
    if (before && now === false && st.value) {
      if (st.value.last_error_code) toast.error(t('ops.settings.geoip.failedToast'))
      else toast.success(t('ops.settings.geoip.updatedToast'))
    }
  },
)

const run = useMutation({ mutationFn: settingsApi.runGeoipUpdate, onSuccess: set })

const provider = ref<'dbip' | 'maxmind'>('dbip')
const accountId = ref('')
const licenseKey = ref('')
watch(
  st,
  (s) => {
    if (!s) return
    provider.value = s.provider
    accountId.value = s.maxmind_account_id ?? ''
  },
  { immediate: true },
)
const dirty = computed(
  () => !!st.value && (provider.value !== st.value.provider || accountId.value !== (st.value.maxmind_account_id ?? '') || !!licenseKey.value),
)
const save = useMutation({
  mutationFn: () =>
    settingsApi.updateGeoip({
      provider: provider.value,
      ...(provider.value === 'maxmind' ? { maxmind_account_id: accountId.value.trim() } : {}),
      ...(licenseKey.value ? { maxmind_license_key: licenseKey.value.trim() } : {}),
    }),
  onSuccess: (s) => {
    set(s)
    licenseKey.value = ''
    toast.success(t('ops.common.saved'))
  },
})

const ready = computed(() => !!st.value?.country.loaded && !!st.value?.asn.loaded)
const dbDate = (d: GeoIPStatus['country']) => (d.loaded && d.build_at ? fmt.date(d.build_at, { dateStyle: 'medium', timeZone: 'UTC' }) : t('ops.settings.geoip.notInstalled'))
const rows = computed(() => {
  const s = st.value
  if (!s) return []
  return [
    [t('ops.settings.geoip.provider'), t(`ops.settings.geoip.providers.${s.provider}`)],
    [t('ops.settings.geoip.lastUpdate'), s.last_update_at ? fmt.relative(s.last_update_at) : t('ops.common.never')],
    [t('ops.settings.geoip.countryDb'), dbDate(s.country)],
    [t('ops.settings.geoip.asnDb'), dbDate(s.asn)],
    [t('ops.settings.geoip.nextUpdate'), fmt.dateTime(s.next_update_at)],
  ]
})

const ip = ref('')
const lookup = useMutation({ mutationFn: () => settingsApi.lookupGeoip(ip.value.trim()) })
const found = computed(() => lookup.data.value)
</script>

<template>
  <QueryError v-if="q.error.value" :error="q.error.value" @retry="q.refetch()" />
  <SkeletonForm v-else-if="!st" :fields="4" />
  <div v-else class="flex flex-col gap-4">
    <Card>
      <CardHeader>
        <CardTitle class="flex items-center gap-2"><Globe class="size-4 text-muted-foreground" aria-hidden="true" /> {{ t('ops.settings.geoip.title') }}</CardTitle>
        <CardDescription>{{ t('ops.settings.geoip.subtitle') }}</CardDescription>
        <CardAction>
          <Button variant="outline" class="h-10 sm:h-8" :disabled="st.updating || run.isPending.value" @click="run.mutate()">
            <RefreshCw :class="st.updating ? 'animate-spin' : ''" /> {{ st.updating ? t('ops.settings.geoip.updating') : t('ops.settings.geoip.updateNow') }}
          </Button>
        </CardAction>
      </CardHeader>
      <CardContent class="flex flex-col gap-4">
        <p
          role="status"
          :class="['rounded-lg px-3 py-2 text-[13px]', ready && !st.last_error_code ? 'bg-success/12' : st.last_error_code ? 'bg-destructive/10' : 'bg-warning/15']"
        >
          <template v-if="st.updating">{{ t('ops.settings.geoip.statusUpdating') }}</template>
          <template v-else-if="st.last_error_code">
            <span class="block font-medium">{{ t('ops.settings.geoip.statusFailed') }}</span>
            {{ t(`ops.settings.geoip.errors.${st.last_error_code}`) }}
            <template v-if="ready"> {{ t('ops.settings.geoip.oldKept') }}</template>
          </template>
          <template v-else-if="ready">{{ t('ops.settings.geoip.statusOk') }}</template>
          <template v-else>{{ t('ops.settings.geoip.statusMissing') }}</template>
        </p>
        <dl class="grid grid-cols-2 gap-x-6 gap-y-3 sm:grid-cols-3">
          <div v-for="[k, v] in rows" :key="k">
            <dt class="text-xs text-muted-foreground">{{ k }}</dt>
            <dd class="font-medium tabular">{{ v }}</dd>
          </div>
        </dl>
        <p class="text-[13px] text-muted-foreground">{{ t('ops.settings.geoip.newOnly') }}</p>
        <p v-if="st.last_error" class="font-mono text-xs break-all text-muted-foreground">{{ st.last_error }}</p>
        <p v-if="st.attribution" class="text-xs text-muted-foreground">
          <a :href="st.attribution_url ?? 'https://db-ip.com'" target="_blank" rel="noopener" class="underline-offset-2 hover:underline">{{ st.attribution }}</a>
        </p>
      </CardContent>
    </Card>

    <Card>
      <form novalidate class="flex flex-col gap-4" @submit.prevent="save.mutate()">
        <CardHeader>
          <CardTitle>{{ t('ops.settings.geoip.sourceTitle') }}</CardTitle>
          <CardDescription>{{ t('ops.settings.geoip.sourceBody') }}</CardDescription>
        </CardHeader>
        <CardContent class="grid gap-5 sm:grid-cols-2">
          <div class="flex flex-col gap-2 sm:col-span-2">
            <Label for="geoip-provider">{{ t('ops.settings.geoip.provider') }}</Label>
            <Select v-model="provider">
              <SelectTrigger id="geoip-provider" class="h-11 w-full md:h-9"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="dbip">{{ t('ops.settings.geoip.providers.dbip') }}</SelectItem>
                <SelectItem value="maxmind">{{ t('ops.settings.geoip.providers.maxmind') }}</SelectItem>
              </SelectContent>
            </Select>
            <p class="text-[13px] text-muted-foreground">{{ t(`ops.settings.geoip.providerHint.${provider}`) }}</p>
          </div>
          <template v-if="provider === 'maxmind'">
            <div class="flex flex-col gap-2">
              <Label for="geoip-account">{{ t('ops.settings.geoip.accountId') }}</Label>
              <Input id="geoip-account" v-model="accountId" inputmode="numeric" autocomplete="off" class="h-11 md:h-9" />
            </div>
            <div class="flex flex-col gap-2">
              <Label for="geoip-key">{{ t('ops.settings.geoip.licenseKey') }}</Label>
              <Input id="geoip-key" v-model="licenseKey" type="password" autocomplete="off" class="h-11 md:h-9" />
              <p class="text-[13px] text-muted-foreground">
                {{ st.maxmind_key_set ? t('ops.settings.geoip.keySet') : t('ops.settings.geoip.keyMissing') }}
              </p>
            </div>
          </template>
        </CardContent>
        <CardFooter class="mt-1 justify-end">
          <Button type="submit" class="h-10 w-full sm:h-8 sm:w-auto" :disabled="!dirty || save.isPending.value">{{ t('ops.common.saveChanges') }}</Button>
        </CardFooter>
      </form>
    </Card>

    <Card>
      <CardHeader>
        <CardTitle>{{ t('ops.settings.geoip.testTitle') }}</CardTitle>
        <CardDescription>{{ t('ops.settings.geoip.testBody') }}</CardDescription>
      </CardHeader>
      <CardContent class="flex flex-col gap-4">
        <form class="flex flex-col gap-2 sm:flex-row" @submit.prevent="ip.trim() && lookup.mutate()">
          <label for="geoip-ip" class="sr-only">{{ t('ops.settings.geoip.ip') }}</label>
          <Input id="geoip-ip" v-model="ip" autocomplete="off" spellcheck="false" placeholder="8.8.8.8" class="h-11 min-w-0 flex-1 font-mono md:h-9" />
          <Button type="submit" class="h-10 md:h-9" :disabled="!ip.trim() || lookup.isPending.value"><Search /> {{ t('ops.settings.geoip.test') }}</Button>
        </form>
        <dl v-if="found" class="grid grid-cols-2 gap-x-6 gap-y-3 sm:grid-cols-3" aria-live="polite">
          <div>
            <dt class="text-xs text-muted-foreground">{{ t('ops.settings.geoip.country') }}</dt>
            <dd class="flex items-center gap-1.5 font-medium">
              <template v-if="found.country_code"><CountryFlag :code="found.country_code" decorative /> {{ fmt.country(found.country_code) }}</template>
              <template v-else>{{ t('ops.settings.geoip.unknown') }}</template>
            </dd>
          </div>
          <div>
            <dt class="text-xs text-muted-foreground">{{ t('ops.settings.geoip.isp') }}</dt>
            <dd class="font-medium">{{ found.isp || t('ops.settings.geoip.unknown') }}</dd>
          </div>
          <div>
            <dt class="text-xs text-muted-foreground">ASN</dt>
            <dd class="font-medium tabular">{{ found.asn ? `AS${found.asn}` : t('ops.settings.geoip.unknown') }}</dd>
          </div>
        </dl>
      </CardContent>
    </Card>
  </div>
</template>
