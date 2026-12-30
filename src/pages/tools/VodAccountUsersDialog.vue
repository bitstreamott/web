<script setup lang="ts">
import { useQuery } from '@tanstack/vue-query'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { vodAccountsApi } from '@/api/vodAccounts'
import type { VodAccount, VodPool } from '@/api/types'
import QueryError from '@/components/common/QueryError.vue'
import ResponsiveDialog from '@/components/common/ResponsiveDialog.vue'
import { Skeleton } from '@/components/ui/skeleton'
import { useFormat } from '@/composables/useFormat'

/** The lines with the most connections through one login of a provider, now. */
const props = defineProps<{ pool: VodPool; account?: VodAccount }>()
const open = defineModel<boolean>('open', { default: false })
const { t } = useI18n()
const fmt = useFormat()
const users = useQuery({
  queryKey: computed(() => ['vod-accounts', 'users', props.pool.id, props.account?.id]),
  queryFn: () => vodAccountsApi.users(props.pool.id, props.account!.id),
  enabled: () => open.value && Boolean(props.account),
  refetchInterval: 10_000,
  meta: { silent: true },
})
</script>

<template>
  <ResponsiveDialog v-model:open="open" class="sm:max-w-lg" :title="t('tools.vodAccounts.users', { name: account?.username ?? '' })" :description="t('tools.vodAccounts.usersText')">
    <div class="pb-4">
      <QueryError v-if="users.isError.value && !users.data.value" :error="users.error.value" @retry="users.refetch()" />
      <Skeleton v-else-if="!users.data.value" class="h-64 rounded-lg" />
      <p v-else-if="!users.data.value.data.length" class="py-6 text-center text-sm text-muted-foreground">{{ t('tools.vodAccounts.usersNone') }}</p>
      <template v-else>
        <p class="mb-2 text-sm text-muted-foreground">
          {{ t('tools.vodAccounts.usersTotal', { n: fmt.number(users.data.value.connections), users: fmt.number(users.data.value.lines), open: fmt.number(users.data.value.open) }) }}
        </p>
        <ol class="divide-y">
          <li v-for="(u, i) in users.data.value.data" :key="u.line_id" class="flex items-center gap-3 py-2.5 text-sm">
            <span class="w-5 shrink-0 text-end text-muted-foreground tabular">{{ i + 1 }}</span>
            <div class="min-w-0 flex-1">
              <RouterLink :to="`/lines/${u.line_id}`" class="font-medium [overflow-wrap:anywhere] hover:underline">{{ u.username || `#${u.line_id}` }}</RouterLink>
              <p v-if="u.owner" class="text-[13px] text-muted-foreground [overflow-wrap:anywhere]">{{ t('tools.vodAccounts.usersOwner', { name: u.owner }) }}</p>
            </div>
            <div class="shrink-0 text-end tabular">
              <p class="font-medium">{{ t('tools.vodAccounts.usersHere', { n: fmt.number(u.connections) }) }}</p>
              <p>{{ t(u.max_connections ? 'tools.vodAccounts.usersOf' : 'tools.vodAccounts.usersNoLimit', { n: fmt.number(u.open), max: fmt.number(u.max_connections) }) }}</p>
              <p class="text-[13px] text-muted-foreground">{{ t('tools.vodAccounts.usersSplit', { live: fmt.number(u.open_live), vod: fmt.number(u.open - u.open_live) }) }}</p>
              <p class="text-[13px] text-muted-foreground">{{ t('tools.vodAccounts.usersIps', { n: fmt.number(u.ips) }, u.ips) }}</p>
            </div>
          </li>
        </ol>
      </template>
    </div>
  </ResponsiveDialog>
</template>
