<script setup lang="ts">
import { Coins, Search, Store } from '@lucide/vue'
import { useQuery } from '@tanstack/vue-query'
import { refDebounced } from '@vueuse/core'
import { computed, ref, useId } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute, useRouter } from 'vue-router'
import { usersApi } from '@/api/ops'
import EmptyState from '@/components/common/EmptyState.vue'
import PageHeader from '@/components/common/PageHeader.vue'
import QueryError from '@/components/common/QueryError.vue'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { useFormat } from '@/composables/useFormat'
import { useAuthStore } from '@/stores/auth'
import CreditsPanel from './CreditsPanel.vue'

/** Admin: pick a reseller, then adjust and read its ledger. Reseller: own balance and ledger. */
const { t } = useI18n()
const fmt = useFormat()
const auth = useAuthStore()
const route = useRoute()
const router = useRouter()
const isAdmin = computed(() => auth.role === 'admin')
const searchId = useId()

const selectedId = computed<number | null>({
  get: () => (isAdmin.value ? Number(route.query.user) || null : (auth.user?.id ?? null)),
  set: (v) => void router.replace({ query: { ...route.query, user: v ?? undefined } }),
})

const term = ref('')
const debounced = refDebounced(term, 250)
const results = useQuery({
  queryKey: computed(() => ['ops', 'users', 'reseller', 'pick', debounced.value]),
  queryFn: () => usersApi.list({ role: 'reseller', q: debounced.value, per_page: 8, sort: 'username' }),
  enabled: computed(() => isAdmin.value && !selectedId.value),
  meta: { silent: true },
})

const user = useQuery({
  queryKey: computed(() => ['ops', 'user', selectedId.value]),
  queryFn: () => usersApi.get(selectedId.value as number),
  enabled: computed(() => selectedId.value !== null),
  meta: { silent: true },
})
const credits = computed(() => user.data.value?.credits ?? (isAdmin.value ? 0 : (auth.user?.credits ?? 0)))
</script>

<template>
  <PageHeader :title="t('ops.credits.title')" :description="isAdmin ? t('ops.credits.subtitleAdmin') : t('ops.credits.subtitleReseller')" />

  <!-- Admin reseller picker -->
  <div v-if="isAdmin" class="mb-6">
    <div v-if="selectedId && user.data.value" class="flex flex-wrap items-center gap-3 rounded-xl border bg-card px-4 py-3">
      <Store class="size-4 text-muted-foreground" aria-hidden="true" />
      <span class="min-w-0 flex-1 truncate font-medium">{{ user.data.value.username }}</span>
      <Button variant="outline" class="h-10 md:h-8" @click="selectedId = null">{{ t('ops.credits.change') }}</Button>
    </div>
    <div v-else-if="!selectedId" class="max-w-md">
      <label :for="searchId" class="mb-1.5 block text-sm font-medium">{{ t('ops.credits.pickReseller') }}</label>
      <div class="relative">
        <Search class="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
        <input
          :id="searchId"
          v-model="term"
          type="search"
          autocomplete="off"
          autocapitalize="off"
          spellcheck="false"
          :placeholder="t('ops.credits.pickPlaceholder')"
          class="h-11 w-full rounded-lg border border-input bg-card pr-3 pl-9 text-base outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 md:h-9 md:text-sm"
        />
      </div>
      <ul class="mt-2 flex flex-col overflow-hidden rounded-xl border bg-card" :aria-label="t('ops.credits.pickReseller')" :aria-busy="results.isFetching.value">
        <template v-if="results.isPending.value">
          <li v-for="i in 3" :key="i" class="px-4 py-3"><Skeleton class="h-4 w-1/2" /></li>
        </template>
        <li v-else-if="!results.data.value?.data.length" class="px-4 py-3 text-sm text-muted-foreground">{{ t('ops.credits.pickEmpty') }}</li>
        <li v-for="r in results.data.value?.data ?? []" v-else :key="r.id" class="border-b last:border-0">
          <button type="button" class="flex min-h-12 w-full items-center gap-3 px-4 py-2 text-left hover:bg-muted/50 focus-visible:bg-muted/50 focus-visible:outline-none" @click="selectedId = r.id">
            <span class="min-w-0 flex-1 truncate font-medium">{{ r.username }}</span>
            <span class="inline-flex items-center gap-1 text-sm text-muted-foreground tabular"><Coins class="size-3.5" aria-hidden="true" />{{ fmt.number(r.credits) }}</span>
          </button>
        </li>
      </ul>
    </div>
  </div>

  <EmptyState v-if="isAdmin && !selectedId" :icon="Coins" :title="t('ops.credits.pickFirst')" />
  <QueryError v-else-if="user.isError.value" :error="user.error.value" @retry="user.refetch()" />
  <div v-else-if="isAdmin && user.isPending.value" class="grid gap-4 lg:grid-cols-[20rem_1fr]"><Skeleton class="h-64" /><Skeleton class="h-64" /></div>
  <CreditsPanel
    v-else-if="selectedId"
    :key="selectedId"
    :user-id="selectedId"
    :username="user.data.value?.username ?? auth.user?.username ?? ''"
    :credits="credits"
    :can-adjust="isAdmin"
  />
</template>
