<script setup lang="ts">
import { ArrowLeft, ShieldCheck } from '@lucide/vue'
import { useQuery } from '@tanstack/vue-query'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { RouterLink, useRoute } from 'vue-router'
import { ApiError } from '@/api/client'
import { usersApi } from '@/api/ops'
import EmptyState from '@/components/common/EmptyState.vue'
import PageHeader from '@/components/common/PageHeader.vue'
import QueryError from '@/components/common/QueryError.vue'
import StatusBadge from '@/components/common/StatusBadge.vue'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { useFormat } from '@/composables/useFormat'
import { useAuthStore } from '@/stores/auth'
import CreditsPanel from './CreditsPanel.vue'
import PasswordCard from './PasswordCard.vue'
import UserEditForm from './UserEditForm.vue'

const route = useRoute()
const { t } = useI18n()
const fmt = useFormat()
const auth = useAuthStore()
const id = computed(() => Number(route.params.id))

const user = useQuery({
  queryKey: computed(() => ['ops', 'user', id.value]),
  queryFn: () => usersApi.get(id.value),
  meta: { silent: true },
})
const u = computed(() => user.data.value)
const notFound = computed(() => user.error.value instanceof ApiError && [403, 404].includes(user.error.value.status))
const backTo = computed(() => (auth.role === 'reseller' ? '/sub-resellers' : u.value?.role === 'admin' ? '/security/admins' : '/resellers'))
</script>

<template>
  <div v-if="user.isPending.value" class="space-y-4" :aria-label="t('ops.common.loading')">
    <Skeleton class="h-8 w-48" />
    <div class="grid gap-4 lg:grid-cols-2"><Skeleton class="h-80" /><Skeleton class="h-80" /></div>
  </div>

  <EmptyState v-else-if="notFound" :title="t('ops.users.detail.notFound')">
    <Button variant="outline" as-child><RouterLink :to="backTo"><ArrowLeft /> {{ t('ops.users.detail.back') }}</RouterLink></Button>
  </EmptyState>

  <QueryError v-else-if="user.isError.value" :error="user.error.value" @retry="user.refetch()" />

  <template v-else-if="u">
    <PageHeader :title="u.username">
      <template #meta>
        <div class="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-sm text-muted-foreground">
          <StatusBadge :status="u.enabled ? 'active' : 'disabled'" size="sm" />
          <span>{{ t(`roles.${u.role}`) }}</span>
          <span v-if="u.totp_enabled" class="inline-flex items-center gap-1 text-success"><ShieldCheck class="size-3.5" aria-hidden="true" /> 2FA</span>
          <span v-if="u.role === 'reseller'">{{ t('ops.users.detail.lines', { count: fmt.number(u.line_count) }, u.line_count) }}</span>
          <span v-if="u.last_login_at">{{ t('ops.users.detail.lastLogin', { when: fmt.relative(u.last_login_at), ip: u.last_login_ip ?? '-' }) }}</span>
          <span v-else>{{ t('ops.users.detail.neverLoggedIn') }}</span>
        </div>
      </template>
      <template #actions>
        <Button variant="outline" class="h-10 md:h-8" as-child><RouterLink :to="backTo"><ArrowLeft /> {{ t('ops.users.detail.back') }}</RouterLink></Button>
      </template>
    </PageHeader>

    <div class="flex flex-col gap-6">
      <CreditsPanel
        v-if="u.role === 'reseller'"
        :user-id="u.id"
        :username="u.username"
        :credits="u.credits"
        :can-adjust="auth.can('users:write') && auth.user?.id !== u.id"
      />
      <div class="grid gap-4 lg:grid-cols-2">
        <UserEditForm :key="u.id" :user="u" />
        <PasswordCard v-if="auth.can('users:write') && auth.user?.id !== u.id" :user="u" />
      </div>
    </div>
  </template>
</template>
