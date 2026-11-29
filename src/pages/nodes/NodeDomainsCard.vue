<script setup lang="ts">
import { RefreshCw, RotateCw, TriangleAlert } from '@lucide/vue'
import { useMutation, useQuery } from '@tanstack/vue-query'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { RouterLink } from 'vue-router'
import { toast } from 'vue-sonner'
import { opsNodesApi, settingsApi } from '@/api/ops'
import type { NodeDomainStatus } from '@/api/types'
import CopyField from '@/components/common/CopyField.vue'
import QueryError from '@/components/common/QueryError.vue'
import StatusBadge, { type Status } from '@/components/common/StatusBadge.vue'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'
import { useFormat } from '@/composables/useFormat'

/** DNS and certificate state for each domain of a server, with the next step in plain words. */
const props = defineProps<{ nodeId: number }>()
const { t } = useI18n()
const fmt = useFormat()

const q = useQuery({
  queryKey: computed(() => ['node', props.nodeId, 'domains']),
  queryFn: () => opsNodesApi.domains(props.nodeId),
  refetchInterval: 60_000,
  meta: { silent: true },
})
const d = computed(() => q.data.value)
const cf = computed(() => d.value?.cloudflare)
const manual = computed(() => !!cf.value && (!cf.value.token_set || !cf.value.zone_set))
const needsDns = computed(() => (d.value?.domains ?? []).some((x) => x.dns !== 'ok'))

const dnsStatus: Record<NodeDomainStatus['dns'], Status> = { ok: 'online', missing: 'error', wrong: 'error', proxied: 'backup', unknown: 'idle' }
const certStatus = (c: NodeDomainStatus['certificate']): Status =>
  !c ? 'idle' : c.status === 'valid' ? 'online' : c.status === 'expiring' ? 'backup' : c.status === 'failed' ? 'error' : 'starting'

const sync = useMutation({
  mutationFn: () => settingsApi.cloudflareSync(false),
  onSuccess: () => {
    toast.success(t('ops.nodes.dns.synced'))
    void q.refetch()
  },
})
const renew = useMutation({
  mutationFn: (id: number) => settingsApi.renewCertificate(id),
  onSuccess: () => {
    toast.success(t('ops.nodes.dns.renewing'))
    void q.refetch()
  },
})
</script>

<template>
  <section class="mb-6">
    <Card>
      <CardHeader>
        <CardTitle><h2>{{ t('ops.nodes.dns.title') }}</h2></CardTitle>
        <CardDescription>{{ t('ops.nodes.dns.subtitle') }}</CardDescription>
      </CardHeader>
      <CardContent class="space-y-4">
        <QueryError v-if="q.isError.value && !d" compact :error="q.error.value" @retry="q.refetch()" />
        <Skeleton v-else-if="!d" class="h-24 w-full" />
        <p v-else-if="!d.domains.length" class="text-sm text-muted-foreground">
          {{ t('ops.nodes.dns.none') }} <RouterLink :to="`/node-settings/${nodeId}`" class="font-medium text-primary hover:underline">{{ t('ops.nodes.dns.addOne') }}</RouterLink>
        </p>
        <template v-else>
          <p v-if="d.proxied" role="note" class="flex gap-2 rounded-lg border border-warning/40 bg-warning/8 px-3 py-2 text-sm text-warning-foreground dark:text-warning">
            <TriangleAlert class="mt-0.5 size-4 shrink-0" aria-hidden="true" /> {{ t('ops.nodes.edit.proxiedWarn') }}
          </p>
          <ul class="divide-y rounded-lg border">
            <li v-for="x in d.domains" :key="x.domain" class="flex flex-col gap-2 px-3 py-2.5 sm:flex-row sm:items-start">
              <div class="min-w-0 flex-1">
                <p class="break-all font-mono text-sm font-medium">{{ x.expected[0]?.name ?? x.domain }}</p>
                <p v-if="x.dns === 'wrong'" class="text-[13px] text-muted-foreground">{{ t('ops.nodes.dns.points', { ips: x.resolved.join(', ') }) }}</p>
                <p v-if="x.certificate?.expires_at" class="text-[13px] text-muted-foreground">{{ t('ops.nodes.dns.expires', { when: fmt.date(x.certificate.expires_at) }) }}</p>
                <p v-if="x.certificate?.last_error" class="text-[13px] text-destructive">{{ x.certificate.last_error }}</p>
              </div>
              <div class="flex flex-wrap items-center gap-2">
                <StatusBadge :status="dnsStatus[x.dns]" :reason="t(`ops.nodes.dns.state.${x.dns}`)" size="sm" />
                <StatusBadge :status="certStatus(x.certificate)" :reason="t(`ops.nodes.dns.cert.${x.certificate?.status ?? 'none'}`)" size="sm" />
                <Button
                  v-if="x.certificate?.id && (x.certificate.status === 'failed' || x.certificate.status === 'expiring')"
                  variant="outline"
                  size="sm"
                  class="h-10 md:h-7"
                  :disabled="renew.isPending.value"
                  @click="renew.mutate(x.certificate.id)"
                >
                  <RotateCw /> {{ t('ops.nodes.dns.retry') }}
                </Button>
              </div>
            </li>
          </ul>

          <!-- Next step -->
          <div v-if="manual && needsDns" class="space-y-3 rounded-lg border bg-muted/40 p-3">
            <p class="text-sm font-medium">{{ t('ops.nodes.dns.manualTitle') }}</p>
            <p class="text-sm text-muted-foreground">{{ t('ops.nodes.dns.manualBody') }}</p>
            <template v-for="x in d.domains.filter((y) => y.dns !== 'ok')" :key="x.domain">
              <CopyField v-for="r in x.expected" :key="r.type + r.name" :label="`${r.type} ${r.name}`" :value="r.content" mono />
            </template>
            <p class="text-[13px] text-muted-foreground">
              {{ t('ops.nodes.dns.manualCert') }}
              <RouterLink to="/settings/domains" class="font-medium text-primary hover:underline">{{ t('ops.nodes.dns.setupCloudflare') }}</RouterLink>
            </p>
          </div>
          <div v-else-if="manual" class="text-[13px] text-muted-foreground">
            {{ t('ops.nodes.dns.manualCert') }}
            <RouterLink to="/settings/domains" class="font-medium text-primary hover:underline">{{ t('ops.nodes.dns.setupCloudflare') }}</RouterLink>
          </div>
          <div v-else-if="cf" class="flex flex-wrap items-center gap-3 text-sm text-muted-foreground">
            <span v-if="cf.last_sync_error" class="text-destructive">{{ t('ops.nodes.dns.syncError') }}</span>
            <span v-else-if="!cf.auto_sync">{{ t('ops.nodes.dns.noAuto', { zone: cf.zone_name }) }}</span>
            <span v-else>{{ t('ops.nodes.dns.auto', { zone: cf.zone_name }) }}</span>
            <Button variant="outline" size="sm" class="h-10 md:h-7" :disabled="sync.isPending.value" @click="sync.mutate()"><RefreshCw /> {{ t('ops.nodes.dns.syncNow') }}</Button>
          </div>
        </template>
      </CardContent>
    </Card>
  </section>
</template>
