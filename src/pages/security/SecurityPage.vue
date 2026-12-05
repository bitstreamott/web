<script setup lang="ts">
import { computed, nextTick, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute, useRouter } from 'vue-router'
import { TriangleAlert } from '@lucide/vue'
import PageHeader from '@/components/common/PageHeader.vue'
import { useAuthStore } from '@/stores/auth'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import AsnsCard from './AsnsCard.vue'
import CountriesCard from './CountriesCard.vue'
import IpsTab from './IpsTab.vue'
import LoginAttemptsTab from './LoginAttemptsTab.vue'
import UserAgentsTab from './UserAgentsTab.vue'

/** Serves /security/ips (nav blockedIps) and /security/geo (nav blockedGeo). The tab lives in ?tab=. */
const { t } = useI18n()
const route = useRoute()
const router = useRouter()
const auth = useAuthStore()

const TABS = ['ips', 'geo', 'userAgents', 'attempts'] as const
type Tab = (typeof TABS)[number]
const fallback = computed<Tab>(() => (route.name === 'blockedGeo' ? 'geo' : 'ips'))
const tab = computed<Tab>({
  get: () => (TABS.includes(route.query.tab as Tab) ? (route.query.tab as Tab) : fallback.value),
  // Each tab has its own filters, so switching starts clean.
  set: (v) => void router.replace({ query: v === fallback.value ? {} : { tab: v } }),
})

const ips = ref<InstanceType<typeof IpsTab>>()
async function blockIp(ip: string) {
  await router.replace({ query: fallback.value === 'ips' ? {} : { tab: 'ips' } })
  await nextTick()
  ips.value?.openWith(ip)
}
</script>

<template>
  <PageHeader :title="t('ops.security.title')" :description="t('ops.security.description')" />
  <p v-if="auth.user && !auth.user.totp_enabled" class="mb-4 flex gap-2 rounded-lg border border-warning/40 bg-warning/10 p-3 text-sm">
    <TriangleAlert class="mt-0.5 size-4 shrink-0" aria-hidden="true" />
    <span>
      {{ t('ops.security.no2fa') }}
      <RouterLink :to="{ name: 'profile' }" class="font-medium underline">{{ t('dbsec.open2fa') }}</RouterLink>
    </span>
  </p>
  <Tabs v-model="tab" class="gap-4">
    <div class="-mx-4 overflow-x-auto overflow-y-hidden px-4 [scrollbar-width:none] md:mx-0 md:px-0">
      <TabsList>
        <TabsTrigger v-for="k in TABS" :key="k" :value="k" class="px-3">{{ t(`ops.security.tabs.${k}`) }}</TabsTrigger>
      </TabsList>
    </div>
    <TabsContent value="ips"><IpsTab ref="ips" /></TabsContent>
    <TabsContent value="geo" class="grid gap-4 xl:grid-cols-2">
      <CountriesCard />
      <AsnsCard />
    </TabsContent>
    <TabsContent value="userAgents"><UserAgentsTab /></TabsContent>
    <TabsContent value="attempts"><LoginAttemptsTab @block="blockIp" /></TabsContent>
  </Tabs>
</template>
