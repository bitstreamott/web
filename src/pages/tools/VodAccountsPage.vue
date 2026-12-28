<script setup lang="ts">
import { KeyRound, Plus } from '@lucide/vue'
import { useQuery } from '@tanstack/vue-query'
import { ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { vodAccountsApi } from '@/api/vodAccounts'
import EmptyState from '@/components/common/EmptyState.vue'
import PageHeader from '@/components/common/PageHeader.vue'
import QueryError from '@/components/common/QueryError.vue'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import VodPoolCard from './VodPoolCard.vue'
import VodPoolDialog from './VodPoolDialog.vue'

/** Tools > VOD multi account: several logins of one provider, in order, for movies and episodes. */
const { t } = useI18n()
const pools = useQuery({ queryKey: ['vod-accounts'], queryFn: vodAccountsApi.list, refetchInterval: 15_000, meta: { silent: true } })
const adding = ref(false)
</script>

<template>
  <PageHeader :title="t('nav.vodAccounts')" :description="t('tools.vodAccounts.subtitle')">
    <template v-if="pools.data.value?.length" #actions>
      <Button class="h-10 md:h-8" @click="adding = true"><Plus /> {{ t('tools.vodAccounts.add') }}</Button>
    </template>
  </PageHeader>

  <QueryError v-if="pools.isError.value && !pools.data.value" :error="pools.error.value" @retry="pools.refetch()" />
  <Skeleton v-else-if="!pools.data.value" class="h-64 rounded-xl" />
  <EmptyState v-else-if="!pools.data.value.length" :icon="KeyRound" :title="t('tools.vodAccounts.emptyTitle')" :description="t('tools.vodAccounts.emptyText')">
    <Button size="lg" @click="adding = true">{{ t('tools.vodAccounts.add') }}</Button>
  </EmptyState>
  <div v-else class="flex max-w-4xl flex-col gap-4">
    <VodPoolCard v-for="p in pools.data.value" :key="p.id" :pool="p" />
  </div>
  <VodPoolDialog v-model:open="adding" :taken="(pools.data.value ?? []).map((p) => p.dns)" />
</template>
