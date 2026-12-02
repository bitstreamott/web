<script setup lang="ts">
import { BadgeCheck, ExternalLink, RefreshCw } from '@lucide/vue'
import { useMutation, useQuery, useQueryClient } from '@tanstack/vue-query'
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { toast } from 'vue-sonner'
import { GET_LICENSE_URL, LICENSE_KEY, settingsApi } from '@/api/ops'
import type { LicenseStatus } from '@/api/types'
import CopyField from '@/components/common/CopyField.vue'
import QueryError from '@/components/common/QueryError.vue'
import SkeletonForm from '@/components/common/skeletons/SkeletonForm.vue'
import { Button } from '@/components/ui/button'
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { useFormat } from '@/composables/useFormat'
import { useAuthStore } from '@/stores/auth'

const { t } = useI18n()
const fmt = useFormat()
const qc = useQueryClient()
const auth = useAuthStore()
const q = useQuery({ queryKey: ['license'], queryFn: settingsApi.license, meta: { silent: true } })
const lic = computed(() => q.data.value)
const key = ref('')
const keyOK = computed(() => !key.value.trim() || LICENSE_KEY.test(key.value.trim().toUpperCase()))
const getLicenseHref = `${GET_LICENSE_URL}?panel=${encodeURIComponent(location.host)}`

const tone: Record<LicenseStatus['status'], string> = {
  active: 'bg-success/12 text-success ring-success/25',
  unregistered: 'bg-muted text-muted-foreground ring-border',
  revoked: 'bg-destructive/10 text-destructive ring-destructive/25',
}

const activate = useMutation({
  mutationFn: () => settingsApi.activateLicense(key.value.trim().toUpperCase() || undefined),
  onSuccess: (l) => {
    qc.setQueryData(['license'], l)
    key.value = ''
    toast.success(t('ops.settings.license.activated'))
  },
})

const explain = computed(() => {
  const l = lic.value
  if (!l) return ''
  if (l.status === 'revoked') return t('ops.settings.license.explain.revoked')
  if (l.status === 'unregistered') return t(l.skipped ? 'ops.settings.license.explain.skipped' : 'ops.settings.license.explain.unregistered')
  return t('ops.settings.license.explain.active')
})

const lastCheck = computed(() => {
  const l = lic.value
  if (!l?.last_check_at) return t('ops.common.never')
  const when = fmt.relative(l.last_check_at)
  return l.last_check_ok === false ? t('ops.settings.license.lastCheckFailed', { when }) : when
})
</script>

<template>
  <QueryError v-if="q.error.value" :error="q.error.value" @retry="q.refetch()" />
  <SkeletonForm v-else-if="!lic" :fields="4" />
  <div v-else class="flex flex-col gap-4">
    <Card>
      <CardHeader>
        <CardTitle class="flex items-center gap-2">
          <BadgeCheck class="size-4 text-muted-foreground" aria-hidden="true" /> {{ t('ops.settings.license.title') }}
        </CardTitle>
        <CardDescription>{{ t('ops.settings.license.subtitle') }}</CardDescription>
        <CardAction>
          <span :class="['inline-flex rounded-full px-2 py-0.5 text-xs font-medium ring-1 ring-inset', tone[lic.status]]">
            {{ t(`ops.settings.license.status.${lic.status}`) }}
          </span>
        </CardAction>
      </CardHeader>
      <CardContent class="flex flex-col gap-4">
        <p role="status" :class="['rounded-lg px-3 py-2 text-[13px]', lic.status === 'revoked' ? 'bg-destructive/10' : 'bg-accent/50']">
          {{ explain }}
          <span v-if="lic.status === 'revoked' && lic.message" class="mt-1 block font-medium">{{ lic.message }}</span>
        </p>
        <CopyField v-if="lic.license_key" :label="t('ops.settings.license.key')" :value="lic.license_key" mono />
        <dl class="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-[auto_1fr]">
          <dt class="text-muted-foreground">{{ t('ops.settings.license.lastCheck') }}</dt>
          <dd>{{ lastCheck }}</dd>
          <template v-if="lic.activated_at">
            <dt class="text-muted-foreground">{{ t('ops.settings.license.activatedAt') }}</dt>
            <dd>{{ fmt.dateTime(lic.activated_at) }}</dd>
          </template>
        </dl>
        <p class="text-[13px] text-muted-foreground">{{ t('ops.settings.license.neverStops') }}</p>
        <CopyField :label="t('ops.settings.license.panelId')" :value="lic.panel_id" mono />
      </CardContent>
    </Card>

    <Card v-if="auth.can('license:write')">
      <CardHeader>
        <CardTitle>{{ t(lic.license_key ? 'ops.settings.license.activateTitle' : 'ops.settings.license.enterTitle') }}</CardTitle>
        <CardDescription>{{ t(lic.license_key ? 'ops.settings.license.activateBody' : 'ops.settings.license.enterBody') }}</CardDescription>
      </CardHeader>
      <CardContent class="flex flex-col gap-3">
        <a
          :href="getLicenseHref"
          target="_blank"
          rel="noopener"
          class="inline-flex w-fit items-center gap-1.5 text-sm font-medium text-primary underline-offset-4 hover:underline"
        >
          {{ t('ops.settings.license.get') }} <ExternalLink class="size-3.5" aria-hidden="true" />
        </a>
        <form class="flex flex-col gap-3 md:flex-row md:items-end" @submit.prevent="keyOK && activate.mutate()">
          <div class="flex flex-1 flex-col gap-1.5">
            <Label for="lic-key">{{ t('ops.settings.license.key') }}</Label>
            <Input
              id="lic-key"
              v-model="key"
              placeholder="BSL-XXXXX-XXXXX-XXXXX-XXXXX"
              autocomplete="off"
              spellcheck="false"
              :aria-invalid="!keyOK"
              aria-describedby="lic-key-hint"
              class="h-11 font-mono md:h-9"
            />
            <p id="lic-key-hint" :class="['text-xs', keyOK ? 'text-muted-foreground' : 'text-destructive']">
              {{ t(keyOK ? (lic.license_key ? 'ops.settings.license.keyHintChange' : 'ops.settings.license.keyHint') : 'ops.settings.license.keyInvalid') }}
            </p>
          </div>
          <Button type="submit" class="h-10 md:h-9" :disabled="activate.isPending.value || !keyOK || (!lic.license_key && !key.trim())">
            <RefreshCw :class="activate.isPending.value ? 'animate-spin' : ''" /> {{ t('ops.settings.license.activate') }}
          </Button>
        </form>
      </CardContent>
    </Card>
  </div>
</template>
