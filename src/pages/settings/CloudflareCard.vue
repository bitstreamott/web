<script setup lang="ts">
import { CloudCog, RefreshCw } from '@lucide/vue'
import { useMutation, useQuery, useQueryClient } from '@tanstack/vue-query'
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { toast } from 'vue-sonner'
import { settingsApi } from '@/api/ops'
import type { CloudflareChange } from '@/api/types'
import EmptyState from '@/components/common/EmptyState.vue'
import QueryError from '@/components/common/QueryError.vue'
import ResponsiveDialog from '@/components/common/ResponsiveDialog.vue'
import CloudflareAccounts from './CloudflareAccounts.vue'
import CloudflareDomains from './CloudflareDomains.vue'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Switch } from '@/components/ui/switch'
import { useFormat } from '@/composables/useFormat'
import SkeletonForm from '@/components/common/skeletons/SkeletonForm.vue'

const { t } = useI18n()
const fmt = useFormat()
const qc = useQueryClient()
const status = useQuery({ queryKey: ['cloudflare'], queryFn: settingsApi.cloudflare, meta: { silent: true } })
const tokenSet = computed(() => status.data.value?.token_set ?? false)
const accounts = ref<{ connect: () => void }>()
const zones = useQuery({ queryKey: ['cloudflare-zones'], queryFn: settingsApi.cloudflareZones, enabled: tokenSet, meta: { silent: true } })

// Automatic updates
const auto = useMutation({
  mutationFn: (auto_sync: boolean) => settingsApi.updateCloudflare({ auto_sync }),
  onSuccess: (s) => {
    qc.setQueryData(['cloudflare'], s)
    toast.success(t('ops.common.saved'))
  },
})

// DNS sync: preview first, then apply.
const preview = ref<CloudflareChange[] | null>(null)
const sync = useMutation({
  mutationFn: (dry: boolean) => settingsApi.cloudflareSync(dry),
  onSuccess: (r, dry) => {
    if (dry) preview.value = r.changes
    else {
      preview.value = null
      void status.refetch()
      toast.success(t('ops.settings.cf.synced', { count: r.changes.filter((c) => c.action !== 'none').length }))
    }
  },
})
const previewOpen = computed({ get: () => preview.value !== null, set: (v) => !v && (preview.value = null) })
const pending = computed(() => (preview.value ?? []).filter((c) => c.action !== 'none').length)
</script>

<template>
  <QueryError v-if="status.error.value" :error="status.error.value" @retry="status.refetch()" />
  <SkeletonForm v-else-if="status.isPending.value" :fields="2" />
  <Card v-else>
    <CardHeader>
      <CardTitle class="flex items-center gap-2"><CloudCog class="size-4 text-muted-foreground" aria-hidden="true" /> {{ t('ops.settings.cf.title') }}</CardTitle>
      <CardDescription>{{ t('ops.settings.cf.subtitle') }}</CardDescription>
    </CardHeader>
    <CardContent class="flex flex-col gap-5">
      <EmptyState v-if="!tokenSet" :icon="CloudCog" :title="t('ops.settings.cf.emptyTitle')" :description="t('ops.settings.cf.emptyBody')">
        <Button class="h-11 md:h-9" @click="accounts?.connect()">{{ t('domainsPlan.fresh.connect') }}</Button>
      </EmptyState>
      <CloudflareAccounts v-if="status.data.value" ref="accounts" :status="status.data.value" />
      <template v-if="tokenSet && status.data.value">
        <QueryError v-if="zones.error.value" compact :error="zones.error.value" @retry="zones.refetch()" />
        <CloudflareDomains v-else :status="status.data.value" :zones="zones.data.value ?? []" />
        <p v-if="status.data.value.last_sync_error" role="alert" class="rounded-lg bg-destructive/10 px-3 py-2 text-[13px] text-destructive">
          {{ status.data.value.last_sync_error }}
        </p>
        <details class="rounded-lg border px-3">
          <summary class="cursor-pointer py-2.5 text-sm font-medium">{{ t('ops.settings.cf.advanced') }}</summary>
          <div class="flex flex-col gap-4 pb-3">
            <label class="flex items-start justify-between gap-4">
              <span>
                <span class="block text-sm font-medium">{{ t('ops.settings.cf.autoSync') }}</span>
                <span class="block text-[13px] text-muted-foreground">{{ t('ops.settings.cf.autoSyncHint') }}</span>
              </span>
              <Switch :model-value="status.data.value.auto_sync" :disabled="auto.isPending.value" @update:model-value="(v) => auto.mutate(v === true)" />
            </label>
            <div class="flex flex-wrap items-center justify-between gap-2">
              <p class="text-[13px] text-muted-foreground">{{ status.data.value.last_sync_at ? t('ops.settings.cf.lastSync', { when: fmt.relative(status.data.value.last_sync_at) }) : '' }}</p>
              <Button variant="outline" size="sm" class="h-10 md:h-8" :disabled="sync.isPending.value" @click="sync.mutate(true)"><RefreshCw /> {{ t('ops.settings.cf.preview') }}</Button>
            </div>
          </div>
        </details>
      </template>
    </CardContent>
  </Card>

  <ResponsiveDialog v-model:open="previewOpen" class="sm:max-w-xl" :title="t('ops.settings.cf.previewTitle')" :description="pending ? t('ops.settings.cf.previewBody', { count: pending }, pending) : t('ops.settings.cf.upToDate')">
    <ul class="flex max-h-80 flex-col divide-y overflow-y-auto rounded-lg border text-sm">
      <li v-for="c in preview ?? []" :key="`${c.type}${c.name}`" class="flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2">
        <span :class="['w-16 shrink-0 text-xs font-medium uppercase', c.action === 'delete' ? 'text-destructive' : c.action === 'none' ? 'text-muted-foreground' : 'text-primary']">
          {{ t(`ops.settings.cf.actions.${c.action}`) }}
        </span>
        <span class="min-w-0 flex-1 truncate font-mono text-[13px]">{{ c.name }}</span>
        <span class="font-mono text-xs text-muted-foreground">{{ c.type }} {{ c.content }}</span>
      </li>
    </ul>
    <template #footer>
      <Button variant="outline" size="lg" @click="preview = null">{{ t('common.cancel') }}</Button>
      <Button size="lg" :disabled="!pending || sync.isPending.value" @click="sync.mutate(false)">{{ t('ops.settings.cf.apply', { count: pending }, pending) }}</Button>
    </template>
  </ResponsiveDialog>
</template>
