<script setup lang="ts">
import { useMutation, useQuery, useQueryClient } from '@tanstack/vue-query'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { toast } from 'vue-sonner'
import { toastError } from '@/api/errors'
import { securityApi, settingsApi } from '@/api/ops'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Switch } from '@/components/ui/switch'
import { useAuthStore } from '@/stores/auth'

/**
 * Tailscale: admins may be limited to the tailnet (security.admin_tailscale_only).
 * Resellers, API keys, the legacy XUI API and the client API keep using the
 * public domain. Over Tailscale the panel opens without the access code.
 */
const { t } = useI18n()
const auth = useAuthStore()
const qc = useQueryClient()
const st = useQuery({ queryKey: ['security', 'tailscale'], queryFn: securityApi.tailscale })
const s = computed(() => st.data.value)
const canWrite = computed(() => auth.can('settings:write'))

const toggle = useMutation({
  mutationFn: (on: boolean) => settingsApi.update('security', { admin_tailscale_only: on }),
  meta: { silent: true },
  onSuccess: (_d, on) => {
    toast.success(on ? t('tailscale.turnedOn') : t('tailscale.turnedOff'))
    void qc.invalidateQueries({ queryKey: ['security', 'tailscale'] })
  },
  onError: toastError,
})
// Turning it on from outside the tailnet would lock this admin out; the server refuses it too.
const blocked = computed(() => !s.value?.admin_only && !s.value?.you_on_tailscale)
</script>

<template>
  <div class="flex flex-col gap-6">
    <Card>
      <CardHeader>
        <CardTitle class="flex items-center gap-2">
          Tailscale
          <Badge v-if="s" :variant="s.connected ? 'default' : 'secondary'">{{ s.connected ? t('tailscale.connected') : t('tailscale.notConnected') }}</Badge>
        </CardTitle>
        <CardDescription>{{ t('tailscale.subtitle') }}</CardDescription>
      </CardHeader>
      <CardContent v-if="s" class="flex flex-col gap-3 text-sm">
        <template v-if="s.connected">
          <p>{{ t('tailscale.openBy') }}</p>
          <ul class="flex flex-col gap-1">
            <li v-for="u in s.panel_urls" :key="u"><a :href="u" class="font-mono underline">{{ u }}</a></li>
          </ul>
          <p class="text-muted-foreground">{{ s.you_on_tailscale ? t('tailscale.youOn') : t('tailscale.youOff') }}</p>
        </template>
        <template v-else>
          <p>{{ t('tailscale.install') }}</p>
          <pre class="overflow-x-auto rounded-md bg-muted p-3 font-mono text-xs">curl -fsSL https://tailscale.com/install.sh | sh
tailscale up</pre>
          <p class="text-muted-foreground">{{ t('tailscale.installHint') }}</p>
        </template>
      </CardContent>
    </Card>

    <Card>
      <CardHeader>
        <CardTitle>{{ t('tailscale.adminOnly') }}</CardTitle>
        <CardDescription>{{ t('tailscale.adminOnlyHint') }}</CardDescription>
      </CardHeader>
      <CardContent v-if="s" class="flex flex-col gap-3 text-sm">
        <label class="flex items-center gap-3">
          <Switch
            :model-value="s.admin_only"
            :disabled="!canWrite || toggle.isPending.value || blocked"
            @update:model-value="(v: boolean) => toggle.mutate(v)"
          />
          <span>{{ s.admin_only ? t('tailscale.on') : t('tailscale.off') }}</span>
        </label>
        <p v-if="blocked" class="text-warning">{{ t('tailscale.needTailnet') }}</p>
        <p class="text-muted-foreground">{{ t('tailscale.recover') }}</p>
        <pre class="w-fit rounded-md bg-muted px-3 py-2 font-mono text-xs">bs-access tailscale off</pre>
      </CardContent>
    </Card>
  </div>
</template>
