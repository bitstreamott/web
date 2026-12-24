<script setup lang="ts">
import { CloudCog, RefreshCw } from '@lucide/vue'
import { useMutation, useQuery, useQueryClient } from '@tanstack/vue-query'
import { useForm } from 'vee-validate'
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { toast } from 'vue-sonner'
import { z } from 'zod'
import { settingsApi } from '@/api/ops'
import type { CloudflareChange, CloudflareStatus } from '@/api/types'
import QueryError from '@/components/common/QueryError.vue'
import ResponsiveDialog from '@/components/common/ResponsiveDialog.vue'
import FormInput from '@/components/form/FormInput.vue'
import CloudflareAccounts from './CloudflareAccounts.vue'
import CloudflareDomains from './CloudflareDomains.vue'
import FormSwitch from '@/components/form/FormSwitch.vue'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from '@/components/ui/card'
import { confirm } from '@/composables/useConfirm'
import { useFormat } from '@/composables/useFormat'
import { useServerForm } from '@/composables/useServerForm'
import { zodForm } from '@/lib/zod-form'
import SkeletonForm from '@/components/common/skeletons/SkeletonForm.vue'

const { t } = useI18n()
const fmt = useFormat()
const qc = useQueryClient()
const status = useQuery({ queryKey: ['cloudflare'], queryFn: settingsApi.cloudflare, meta: { silent: true } })
const tokenSet = computed(() => status.data.value?.token_set ?? false)
const zones = useQuery({ queryKey: ['cloudflare-zones'], queryFn: settingsApi.cloudflareZones, enabled: tokenSet, meta: { silent: true } })

const setStatus = (s: CloudflareStatus) => qc.setQueryData(['cloudflare'], s)

// Token (write only)
const token = ref('')
const email = ref('')
const saveToken = useMutation({
  mutationFn: () => settingsApi.setCloudflareToken(token.value.trim(), email.value.trim()),
  onSuccess: (s) => {
    setStatus(s)
    token.value = email.value = ''
    void qc.invalidateQueries({ queryKey: ['cloudflare-zones'] })
    toast.success(t('ops.settings.cf.tokenSaved'))
  },
})
const removeToken = useMutation({
  mutationFn: settingsApi.removeCloudflareToken,
  onSuccess: () => {
    void status.refetch()
    toast.success(t('ops.settings.cf.tokenRemoved'))
  },
})
async function askRemove() {
  const ok = await confirm({
    title: t('ops.settings.cf.removeTitle'),
    description: t('ops.settings.cf.removeBody'),
    confirmText: t('ops.settings.cf.removeToken'),
    destructive: true,
  })
  if (ok) removeToken.mutate()
}

// Zone and records
const form = useForm({
  initialValues: { panel_record: '', panel_proxied: false, auto_sync: true },
  validationSchema: zodForm(z.object({ panel_record: z.string(), panel_proxied: z.boolean(), auto_sync: z.boolean() })),
})
const fill = (s: NonNullable<typeof status.data.value>) =>
  form.resetForm({ values: { panel_record: s.panel_record ?? '', panel_proxied: s.panel_proxied ?? false, auto_sync: s.auto_sync } })
useServerForm(() => status.data.value, () => form.meta.value.dirty, fill)
const saveConfig = useMutation({
  mutationFn: settingsApi.updateCloudflare,
  onSuccess: (s) => {
    fill(s)
    setStatus(s)
    toast.success(t('ops.common.saved'))
  },
})
const submit = form.handleSubmit((v) =>
  saveConfig.mutate({ panel_record: v.panel_record || null, panel_proxied: v.panel_proxied, auto_sync: v.auto_sync }),
)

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
      <CardTitle class="flex items-center gap-2"><CloudCog class="size-4 text-muted-foreground" aria-hidden="true" /> Cloudflare</CardTitle>
      <CardDescription>{{ t('ops.settings.cf.subtitle') }}</CardDescription>
    </CardHeader>
    <CardContent class="flex flex-col gap-5">
      <!-- Global API Key with the account email (or an API token, email empty) -->
      <div class="flex flex-col gap-1.5">
        <label for="cf-email" class="text-sm font-medium">{{ t('ops.settings.cf.email') }}</label>
        <input id="cf-email" v-model="email" type="email" autocomplete="off" spellcheck="false" class="h-11 min-w-0 flex-1 rounded-lg border border-input bg-card px-3 text-base outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 md:h-9 md:text-sm dark:bg-input/30" />
      </div>
      <div class="flex flex-col gap-1.5">
        <label for="cf-token" class="text-sm font-medium">{{ t('ops.settings.cf.token') }}</label>
        <div class="flex flex-col gap-2 sm:flex-row">
          <input
            id="cf-token"
            v-model="token"
            type="password"
            autocomplete="off"
            autocapitalize="off"
            spellcheck="false"
            :placeholder="tokenSet ? t('ops.settings.cf.tokenReplace') : ''"
            aria-describedby="cf-token-hint"
            class="h-11 min-w-0 flex-1 rounded-lg border border-input bg-card px-3 text-base outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 md:h-9 md:text-sm dark:bg-input/30"
          />
          <Button class="h-10 md:h-9" :disabled="!token.trim() || saveToken.isPending.value" @click="saveToken.mutate()">
            {{ tokenSet ? t('ops.settings.cf.replaceToken') : t('ops.settings.cf.saveToken') }}
          </Button>
          <Button v-if="tokenSet" variant="destructive" class="h-10 md:h-9" @click="askRemove">{{ t('ops.settings.cf.removeToken') }}</Button>
        </div>
        <p id="cf-token-hint" class="text-[13px] text-muted-foreground">
          {{ tokenSet ? t('ops.settings.cf.tokenSet', { hint: status.data.value?.token_hint ?? '' }) : t('ops.settings.cf.tokenHint') }}
        </p>
      </div>

      <form v-if="tokenSet" id="cf-form" novalidate class="grid gap-5 border-t pt-5 sm:grid-cols-2" @submit.prevent="submit">
        <FormInput name="panel_record" :label="t('ops.settings.cf.panelRecord')" :description="t('ops.settings.cf.panelRecordHint')" placeholder="panel.example.com" plain />
        <FormSwitch class="sm:col-span-2" name="panel_proxied" :label="t('ops.settings.cf.proxied')" :description="t('ops.settings.cf.proxiedHint')" />
        <FormSwitch class="sm:col-span-2" name="auto_sync" :label="t('ops.settings.cf.autoSync')" :description="t('ops.settings.cf.autoSyncHint')" />
      </form>
      <CloudflareAccounts v-if="tokenSet && status.data.value" :status="status.data.value" />
      <QueryError v-if="tokenSet && zones.error.value" compact :error="zones.error.value" @retry="zones.refetch()" />
      <CloudflareDomains v-else-if="tokenSet && status.data.value" :status="status.data.value" :zones="zones.data.value ?? []" />

      <p v-if="status.data.value?.last_sync_at" class="text-[13px] text-muted-foreground">
        {{ t('ops.settings.cf.lastSync', { when: fmt.relative(status.data.value.last_sync_at) }) }}
      </p>
      <p v-if="status.data.value?.last_sync_error" role="alert" class="rounded-lg bg-destructive/10 px-3 py-2 text-[13px] text-destructive">
        {{ status.data.value.last_sync_error }}
      </p>
    </CardContent>
    <CardFooter v-if="tokenSet" class="mt-1 flex-wrap justify-end gap-2">
      <Button variant="outline" class="h-10 flex-1 sm:h-8 sm:flex-none" :disabled="sync.isPending.value" @click="sync.mutate(true)">
        <RefreshCw /> {{ t('ops.settings.cf.preview') }}
      </Button>
      <Button type="submit" form="cf-form" class="h-10 flex-1 sm:h-8 sm:flex-none" :disabled="saveConfig.isPending.value">{{ t('ops.common.saveChanges') }}</Button>
    </CardFooter>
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
