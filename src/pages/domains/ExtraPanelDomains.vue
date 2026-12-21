<script setup lang="ts">
import { Globe, Plus, RotateCw, Trash2 } from '@lucide/vue'
import { useMutation, useQuery, useQueryClient } from '@tanstack/vue-query'
import { ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { toast } from 'vue-sonner'
import { domainsApi } from '@/api/domains'
import type { DomainsExtraHost, DomainsView } from '@/api/types'
import QueryError from '@/components/common/QueryError.vue'
import SkeletonForm from '@/components/common/skeletons/SkeletonForm.vue'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { confirm } from '@/composables/useConfirm'
import { useFormat } from '@/composables/useFormat'

/** More panel domains proxied by a Cloudflare account the panel does not manage. */
const { t } = useI18n()
const fmt = useFormat()
const qc = useQueryClient()
const view = useQuery({ queryKey: ['domains'], queryFn: domainsApi.get, meta: { silent: true } })
const set = (v: DomainsView) => qc.setQueryData(['domains'], v)
const host = ref('')

const tone: Record<DomainsExtraHost['status'], string> = {
  ok: 'bg-success/12 text-success ring-success/25',
  pending: 'bg-info/12 text-info ring-info/25',
  dns_missing: 'bg-warning/15 text-warning-foreground ring-warning/30 dark:text-warning',
  not_cloudflare: 'bg-destructive/10 text-destructive ring-destructive/25',
  unreachable: 'bg-destructive/10 text-destructive ring-destructive/25',
}
const after = (v: DomainsView, h: string) => {
  set(v)
  const e = v.plan.extra_hosts?.find((x) => x.host === h)
  if (e?.status === 'ok') toast.success(t('ops.domains.extra.okToast', { host: h }))
  else toast.error(t('ops.domains.extra.failToast', { host: h }))
}
const add = useMutation({
  mutationFn: () => domainsApi.addExtra(host.value.trim()),
  onSuccess: (v) => {
    const h = v.plan.extra_hosts?.at(-1)?.host ?? host.value
    host.value = ''
    after(v, h)
  },
})
const check = useMutation({ mutationFn: (h: string) => domainsApi.checkExtra(h), onSuccess: (v, h) => after(v, h) })
const remove = useMutation({ mutationFn: (h: string) => domainsApi.removeExtra(h), onSuccess: (v) => set(v) })
async function askRemove(h: string) {
  const ok = await confirm({
    title: t('ops.domains.extra.removeTitle', { host: h }),
    description: t('ops.domains.extra.removeBody'),
    confirmText: t('ops.domains.extra.remove'),
    destructive: true,
  })
  if (ok) remove.mutate(h)
}
const url = (e: DomainsExtraHost) => (e.ports === 'panel' ? `https://${e.host}:2083/` : `https://${e.host}/`)
</script>

<template>
  <QueryError v-if="view.error.value" :error="view.error.value" @retry="view.refetch()" />
  <SkeletonForm v-else-if="view.isPending.value" :fields="2" />
  <Card v-else>
    <CardHeader>
      <CardTitle class="flex items-center gap-2"><Globe class="size-4 text-muted-foreground" aria-hidden="true" /> {{ t('ops.domains.extra.title') }}</CardTitle>
      <CardDescription>{{ t('ops.domains.extra.subtitle') }}</CardDescription>
    </CardHeader>
    <CardContent class="flex flex-col gap-5">
      <div role="note" class="rounded-lg border border-warning/30 bg-warning/10 px-3 py-2.5 text-[13px]">
        <p class="font-medium">{{ t('ops.domains.extra.cfTitle') }}</p>
        <ol class="mt-1 list-decimal space-y-0.5 ps-5 text-muted-foreground">
          <li>{{ t('ops.domains.extra.step1') }}</li>
          <li>{{ t('ops.domains.extra.step2') }}</li>
          <li>{{ t('ops.domains.extra.step3') }}</li>
          <li>{{ t('ops.domains.extra.step4') }}</li>
        </ol>
      </div>
      <form class="flex flex-col gap-1.5" novalidate @submit.prevent="host.trim() && add.mutate()">
        <label for="extra-host" class="text-sm font-medium">{{ t('ops.domains.extra.host') }}</label>
        <div class="flex flex-col gap-2 sm:flex-row">
          <input
            id="extra-host"
            v-model="host"
            type="text"
            inputmode="url"
            autocomplete="off"
            autocapitalize="off"
            spellcheck="false"
            placeholder="painel.example.com"
            class="h-11 min-w-0 flex-1 rounded-lg border border-input bg-card px-3 text-base outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 md:h-9 md:text-sm dark:bg-input/30"
          />
          <Button type="submit" class="h-10 md:h-9" :disabled="!host.trim() || add.isPending.value"><Plus /> {{ add.isPending.value ? t('ops.domains.extra.checking') : t('ops.domains.extra.add') }}</Button>
        </div>
        <p class="text-[13px] text-muted-foreground">{{ t('ops.domains.extra.hostHint') }}</p>
      </form>
      <p v-if="!view.data.value?.plan.extra_hosts?.length" class="rounded-lg border border-dashed p-4 text-center text-sm text-muted-foreground">{{ t('ops.domains.extra.empty') }}</p>
      <ul v-else class="flex flex-col divide-y rounded-lg border">
        <li v-for="e in view.data.value.plan.extra_hosts" :key="e.host" class="flex flex-col gap-2 p-3 sm:flex-row sm:items-start">
          <div class="flex min-w-0 flex-1 flex-col gap-1">
            <div class="flex flex-wrap items-center gap-2">
              <span class="truncate font-mono text-sm">{{ e.host }}</span>
              <span :class="['rounded-full px-2 py-0.5 text-xs font-medium ring-1 ring-inset', tone[e.status]]">{{ t(`ops.domains.extra.status.${e.status}`) }}</span>
            </div>
            <p v-if="e.status === 'ok'" class="text-[13px] text-muted-foreground">
              {{ t(e.ports === 'panel' ? 'ops.domains.extra.okPanelPort' : 'ops.domains.extra.okStandard') }}
              <a :href="url(e)" target="_blank" rel="noopener" class="font-mono text-primary underline-offset-2 hover:underline">{{ url(e) }}</a>
            </p>
            <p v-else-if="e.error" class="text-[13px] text-destructive">{{ t(`ops.domains.extra.why.${e.status}`) }}</p>
            <p v-if="e.addresses.length" class="font-mono text-xs text-muted-foreground">{{ e.addresses.join(', ') }}</p>
            <p v-if="e.checked_at" class="text-xs text-muted-foreground">{{ t('ops.domains.extra.checkedAt', { when: fmt.relative(e.checked_at) }) }}</p>
          </div>
          <div class="flex gap-1">
            <Button variant="outline" size="sm" :disabled="check.isPending.value" @click="check.mutate(e.host)"><RotateCw /> {{ t('ops.domains.extra.check') }}</Button>
            <Button variant="ghost" size="icon" class="text-destructive" :aria-label="t('ops.domains.extra.remove')" @click="askRemove(e.host)"><Trash2 /></Button>
          </div>
        </li>
      </ul>
    </CardContent>
  </Card>
</template>
