<script setup lang="ts">
import { Activity, CalendarClock, Coins, Gift, LifeBuoy, MessageCircle, RotateCw, UserPlus, Users } from '@lucide/vue'
import { useQuery } from '@tanstack/vue-query'
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { RouterLink } from 'vue-router'
import { brandingApi } from '@/api/branding'
import { linesApi } from '@/api/ops'
import type { Line } from '@/api/types'
import EmptyState from '@/components/common/EmptyState.vue'
import PageHeader from '@/components/common/PageHeader.vue'
import QueryError from '@/components/common/QueryError.vue'
import StatCard from '@/components/common/StatCard.vue'
import StatusBadge from '@/components/common/StatusBadge.vue'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'
import { useFormat } from '@/composables/useFormat'
import { daysLeft, lineStatus } from '@/lib/ops'
import AccessDialog from '@/pages/lines/AccessDialog.vue'
import NoCreditsBanner from '@/pages/lines/NoCreditsBanner.vue'
import RenewDialog from '@/pages/lines/RenewDialog.vue'
import { useAuthStore } from '@/stores/auth'

// Counts come straight from the lines list (meta.total), so the home works with the reseller's own scope.
const { t } = useI18n()
const fmt = useFormat()
const auth = useAuthStore()
// Own key: the public brand cached by the login screen has no support contact.
const brand = useQuery({ queryKey: ['branding', 'signed-in'], queryFn: brandingApi.get, meta: { silent: true } })
const support = computed(() => brand.data.value?.support_contact ?? '')

const count = (status: string) =>
  useQuery({
    queryKey: ['lines', 'count', status],
    queryFn: () => linesApi.list({ status, per_page: 1 }).then((r) => r.meta.total),
    refetchInterval: 30_000,
    meta: { silent: true },
  })
const active = count('active')
const online = count('online')

const in3days = () => ({ exp_after: new Date().toISOString(), exp_before: new Date(Date.now() + 3 * 86400_000).toISOString() })
const expiring = useQuery({
  queryKey: ['lines', 'home-expiring'],
  queryFn: () => linesApi.list({ ...in3days(), sort: 'exp_date', per_page: 8 }),
  refetchInterval: 60_000,
  meta: { silent: true },
})
const expiringRows = computed(() => expiring.data.value?.data ?? [])

const accessLine = ref<Line | null>(null)
const accessOpen = ref(false)
const renewLine = ref<Line | null>(null)
const renewOpen = ref(false)
</script>

<template>
  <PageHeader :title="t('reseller.home.title', { name: auth.user?.username ?? '' })" :description="t('reseller.home.subtitle')">
    <template #actions>
      <Button variant="outline" as-child class="h-10 md:h-8"><RouterLink to="/lines/new?type=trial"><Gift /> {{ t('reseller.home.newTrial') }}</RouterLink></Button>
      <Button as-child class="h-10 md:h-8"><RouterLink to="/lines/new"><UserPlus /> {{ t('reseller.home.newClient') }}</RouterLink></Button>
    </template>
  </PageHeader>

  <NoCreditsBanner />
  <div v-if="support" class="mb-6 flex items-start gap-3 rounded-xl border bg-card p-4 text-sm">
    <LifeBuoy class="mt-0.5 size-4 shrink-0 text-primary" aria-hidden="true" />
    <div class="min-w-0">
      <p class="font-medium">{{ t('ops.settings.branding.supportCard') }}</p>
      <p class="break-words whitespace-pre-line text-muted-foreground">{{ support }}</p>
    </div>
  </div>
  <section class="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4" :aria-label="t('dashboard.kpis')">
    <StatCard :label="t('reseller.home.credits')" :value="fmt.number(auth.user?.credits ?? 0)" :icon="Coins" to="/credits" />
    <StatCard :label="t('reseller.home.active')" :value="fmt.number(active.data.value ?? 0)" :loading="active.isPending.value" :icon="Users" to="/lines?status=active" />
    <StatCard :label="t('reseller.home.online')" :value="fmt.number(online.data.value ?? 0)" :loading="online.isPending.value" :icon="Activity" to="/lines?status=online" />
    <StatCard
      :label="t('reseller.home.expiring')"
      :value="fmt.number(expiring.data.value?.meta.total ?? 0)"
      :loading="expiring.isPending.value"
      :icon="CalendarClock"
      to="/lines/expiring?within=3"
    />
  </section>

  <Card>
    <CardHeader>
      <CardTitle>{{ t('reseller.home.expiringTitle') }}</CardTitle>
      <CardDescription>{{ t('reseller.home.expiringSubtitle') }}</CardDescription>
    </CardHeader>
    <CardContent class="px-0">
      <div v-if="expiring.error.value" class="px-4"><QueryError :error="expiring.error.value" @retry="expiring.refetch()" /></div>
      <ul v-else-if="expiring.isPending.value" class="flex flex-col gap-3 px-4">
        <li v-for="i in 3" :key="i"><Skeleton class="h-12 w-full" /></li>
      </ul>
      <div v-else-if="!expiringRows.length" class="px-4">
        <EmptyState :icon="CalendarClock" :title="t('ops.lines.noExpiring3')">
          <Button variant="outline" as-child><RouterLink to="/lines"><Users /> {{ t('reseller.home.seeClients') }}</RouterLink></Button>
        </EmptyState>
      </div>
      <ul v-else class="flex flex-col divide-y">
        <li v-for="l in expiringRows" :key="l.id" class="flex flex-wrap items-center gap-3 px-4 py-3">
          <div class="min-w-0 flex-1">
            <p class="flex items-center gap-2 font-medium">
              <RouterLink :to="`/lines/${l.id}`" class="hover:underline">{{ l.client_name || l.username }}</RouterLink>
              <span v-if="l.client_name" class="text-xs font-normal text-muted-foreground">{{ l.username }}</span>
              <span v-if="l.active_connections > 0" class="size-2 rounded-full bg-success" :aria-label="t('reseller.home.onlineNow')" role="img" />
            </p>
            <p :class="['text-sm', (daysLeft(l.exp_date) ?? 9) < 1 ? 'font-medium text-destructive' : 'text-muted-foreground']">
              {{ l.exp_date ? t('reseller.home.expires', { when: fmt.relative(l.exp_date) }) : '' }}
            </p>
          </div>
          <StatusBadge :status="lineStatus(l)" size="sm" />
          <div class="flex w-full gap-2 sm:w-auto">
            <Button
              variant="outline"
              class="h-11 flex-1 sm:h-8 sm:flex-none"
              :aria-label="t('reseller.home.whatsappFor', { name: l.username })"
              @click="(accessLine = l), (accessOpen = true)"
            >
              <MessageCircle /> {{ t('reseller.home.whatsapp') }}
            </Button>
            <Button class="h-11 flex-1 sm:h-8 sm:flex-none" :aria-label="t('reseller.home.renewFor', { name: l.username })" @click="(renewLine = l), (renewOpen = true)">
              <RotateCw /> {{ t('reseller.home.renew') }}
            </Button>
          </div>
        </li>
      </ul>
    </CardContent>
  </Card>

  <AccessDialog v-model:open="accessOpen" :line="accessLine" />
  <RenewDialog v-model:open="renewOpen" :line="renewLine" />
</template>
