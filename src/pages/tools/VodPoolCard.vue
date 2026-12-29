<script setup lang="ts">
import { KeyRound, LoaderCircle, Plus, RefreshCw, SlidersHorizontal, Trash2, Users } from '@lucide/vue'
import { useMutation, useQueryClient } from '@tanstack/vue-query'
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { toastError } from '@/api/errors'
import { vodAccountsApi } from '@/api/vodAccounts'
import type { VodAccount, VodPool } from '@/api/types'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Switch } from '@/components/ui/switch'
import { confirm } from '@/composables/useConfirm'
import { useFormat } from '@/composables/useFormat'
import { moveItem } from '@/pages/content/shared/lib'
import ReorderList from '@/pages/content/shared/ReorderList.vue'
import VodAccountDialog from './VodAccountDialog.vue'
import VodAccountUsersDialog from './VodAccountUsersDialog.vue'
import VodPoolDialog from './VodPoolDialog.vue'

/** One provider address: its rule, its logins in order and who gets the next viewers. */
const props = defineProps<{ pool: VodPool }>()
const { t } = useI18n()
const fmt = useFormat()
const qc = useQueryClient()

const reserve = (a: VodAccount) => (props.pool.reserve_mode === 'percent' ? Math.floor((a.max_connections * props.pool.reserve_value) / 100) : props.pool.reserve_value)
const used = (a: VodAccount) => a.active_cons + a.opened
const free = (a: VodAccount) => Math.max(0, a.max_connections - used(a))
const current = computed(() => props.pool.accounts.find((a) => a.id === props.pool.current_id))
const works = (a: VodAccount) => a.enabled && !a.error
const full = computed(() => {
  const list = props.pool.accounts.filter(works)
  return list.length > 0 && list.every((a) => a.max_connections > 0 && free(a) < reserve(a))
})
const tone = (a: VodAccount) => (free(a) === 0 ? 'bg-destructive' : free(a) < reserve(a) ? 'bg-warning' : 'bg-primary')

const run = useMutation({
  mutationFn: (fn: () => Promise<unknown>) => fn(),
  onError: toastError,
  onSettled: () => qc.invalidateQueries({ queryKey: ['vod-accounts'] }),
})
const checking = ref(false)
async function check() {
  checking.value = true
  await run.mutateAsync(() => vodAccountsApi.check(props.pool.id)).catch(() => {})
  checking.value = false
}
const move = (from: number, to: number) => run.mutate(() => vodAccountsApi.update(props.pool.id, { order: moveItem(props.pool.accounts, from, to).map((a) => a.id) }))

async function removePool() {
  if (await confirm({ title: t('tools.vodAccounts.removePool', { dns: props.pool.dns }), description: t('tools.vodAccounts.removePoolText'), confirmText: t('tools.vodAccounts.remove'), destructive: true }))
    run.mutate(() => vodAccountsApi.remove(props.pool.id))
}
async function removeAccount(a: VodAccount) {
  if (await confirm({ title: t('tools.vodAccounts.removeAccount', { name: a.username }), description: t('tools.vodAccounts.removeAccountText'), confirmText: t('tools.vodAccounts.remove'), destructive: true }))
    run.mutate(() => vodAccountsApi.removeAccount(props.pool.id, a.id))
}
const rule = ref(false)
const account = ref(false)
const editing = ref<VodAccount>()
const watching = ref(false)
const watched = ref<VodAccount>()
function who(a: VodAccount) {
  watched.value = a
  watching.value = true
}
function edit(a?: VodAccount) {
  editing.value = a
  account.value = true
}
</script>

<template>
  <Card class="gap-4 p-4 sm:p-5">
    <div class="flex items-start justify-between gap-3">
      <div class="min-w-0">
        <h2 class="font-mono text-sm font-semibold [overflow-wrap:anywhere]">{{ pool.dns }}</h2>
        <p class="mt-1 text-sm text-muted-foreground">
          <template v-if="!pool.enabled">{{ t('tools.vodAccounts.off') }}</template>
          <i18n-t v-else-if="current" keypath="tools.vodAccounts.receiving" tag="span" scope="global"
            ><template #name><strong class="font-medium text-foreground">{{ current.username }}</strong></template></i18n-t
          >
          <template v-else>{{ t('tools.vodAccounts.none') }}</template>
        </p>
      </div>
      <Switch :model-value="pool.enabled" :aria-label="t('tools.vodAccounts.enabled')" @update:model-value="(v: boolean) => run.mutate(() => vodAccountsApi.update(pool.id, { enabled: v }))" />
    </div>

    <p v-if="pool.enabled && full" role="status" class="rounded-lg bg-warning/12 px-3 py-2 text-sm text-warning-foreground dark:text-warning">{{ t('tools.vodAccounts.full') }}</p>

    <div class="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 rounded-lg bg-muted/60 px-3 py-2 text-sm">
      <p>
        {{ t(`tools.vodAccounts.rule.${pool.reserve_mode}`, { n: fmt.number(pool.reserve_value) }) }}
        <span class="text-muted-foreground">
          {{ t('tools.vodAccounts.every', { n: pool.check_minutes }, pool.check_minutes) }}
          <template v-if="pool.checked_at">{{ t('tools.vodAccounts.checked', { when: fmt.relative(pool.checked_at) }) }}</template>
        </span>
      </p>
      <div class="flex gap-2">
        <Button variant="outline" size="sm" @click="rule = true"><SlidersHorizontal /> {{ t('tools.vodAccounts.change') }}</Button>
        <Button variant="outline" size="sm" :disabled="checking" @click="check"><LoaderCircle v-if="checking" class="animate-spin" /><RefreshCw v-else /> {{ t('tools.vodAccounts.check') }}</Button>
      </div>
    </div>

    <ReorderList :items="pool.accounts" :item-key="(a) => a.id" :item-label="(a) => a.username" dense @move="move">
      <template #default="{ item: a }">
        <div class="flex flex-wrap items-center gap-x-4 gap-y-2">
          <div :class="['min-w-0 flex-1 basis-60', !a.enabled && 'opacity-60']">
            <p class="flex flex-wrap items-center gap-2">
              <button type="button" class="cursor-pointer rounded-sm text-start text-sm font-medium [overflow-wrap:anywhere] hover:underline" @click="who(a)">{{ a.username }}</button>
              <Badge v-if="!a.enabled" variant="secondary">{{ t('tools.vodAccounts.paused') }}</Badge>
              <Badge v-else-if="a.error" :variant="a.error === 'unreachable' ? 'warning' : 'destructive'">{{ t(`tools.vodAccounts.state.${a.error}`) }}</Badge>
              <Badge v-else-if="pool.enabled && a.id === pool.current_id" variant="success">{{ t('tools.vodAccounts.now') }}</Badge>
            </p>
            <template v-if="a.checked_at">
              <div
                v-if="a.max_connections"
                class="mt-2 h-1.5 overflow-hidden rounded-full bg-muted"
                role="meter"
                :aria-label="t('tools.vodAccounts.usage')"
                aria-valuemin="0"
                :aria-valuemax="a.max_connections"
                :aria-valuenow="Math.min(used(a), a.max_connections)"
              >
                <div :class="['h-full rounded-full transition-[width]', tone(a)]" :style="{ width: `${Math.min(100, (used(a) / a.max_connections) * 100)}%` }" />
              </div>
              <p class="mt-1.5 text-[13px] text-muted-foreground tabular">
                <template v-if="a.max_connections">{{ t('tools.vodAccounts.inUse', { used: fmt.number(used(a)), max: fmt.number(a.max_connections), free: fmt.number(free(a)) }) }}</template>
                <template v-else>{{ t('tools.vodAccounts.noLimit', { used: fmt.number(used(a)) }) }}</template>
                <template v-if="a.exp_date"> · {{ t('tools.vodAccounts.expires', { date: fmt.date(a.exp_date) }) }}</template>
              </p>
              <p v-if="a.max_connections && reserve(a) >= a.max_connections" class="mt-1 text-[13px] text-warning-foreground dark:text-warning">{{ t('tools.vodAccounts.tooSmall') }}</p>
            </template>
          </div>
          <div class="flex items-center gap-1">
            <Switch
              class="me-2"
              :model-value="a.enabled"
              :aria-label="t('tools.vodAccounts.use', { name: a.username })"
              @update:model-value="(v: boolean) => run.mutate(() => vodAccountsApi.updateAccount(pool.id, a.id, { enabled: v }))"
            />
            <Button variant="ghost" size="sm" :aria-label="t('tools.vodAccounts.users', { name: a.username })" @click="who(a)"><Users /> {{ t('tools.vodAccounts.usersButton') }}</Button>
            <Button variant="ghost" size="icon-sm" :aria-label="t('tools.vodAccounts.password', { name: a.username })" @click="edit(a)"><KeyRound /></Button>
            <Button variant="ghost" size="icon-sm" :disabled="pool.accounts.length === 1" :aria-label="t('tools.vodAccounts.removeAccount', { name: a.username })" @click="removeAccount(a)"><Trash2 /></Button>
          </div>
        </div>
      </template>
    </ReorderList>

    <div class="flex flex-wrap justify-between gap-2">
      <Button variant="outline" @click="edit()"><Plus /> {{ t('tools.vodAccounts.addAccount') }}</Button>
      <Button variant="ghost" class="text-muted-foreground" @click="removePool"><Trash2 /> {{ t('tools.vodAccounts.removeDns') }}</Button>
    </div>

    <details v-if="pool.switches.length" class="border-t pt-3 text-sm">
      <summary class="cursor-pointer font-medium">{{ t('tools.vodAccounts.history') }}</summary>
      <ul class="mt-2 space-y-1.5">
        <li v-for="(s, i) in pool.switches" :key="i" class="flex flex-wrap gap-x-3 text-muted-foreground">
          <span class="tabular">{{ fmt.dateTime(s.at) }}</span>
          <span class="text-foreground">{{ t(`tools.vodAccounts.reason.${s.reason}`, { from: s.from, to: s.to }) }}</span>
        </li>
      </ul>
    </details>

    <VodPoolDialog v-model:open="rule" :pool="pool" />
    <VodAccountUsersDialog v-model:open="watching" :pool="pool" :account="watched" />
    <VodAccountDialog v-model:open="account" :pool="pool" :account="editing" />
  </Card>
</template>
