<script setup lang="ts">
import { Laptop, Smartphone } from '@lucide/vue'
import { useMutation, useQuery, useQueryClient } from '@tanstack/vue-query'
import { useI18n } from 'vue-i18n'
import { toast } from 'vue-sonner'
import { accountApi } from '@/api/ops'
import type { Session } from '@/api/types'
import QueryError from '@/components/common/QueryError.vue'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'
import { confirm } from '@/composables/useConfirm'
import { useFormat } from '@/composables/useFormat'

const { t } = useI18n()
const fmt = useFormat()
const qc = useQueryClient()
const q = useQuery({ queryKey: ['me-sessions'], queryFn: accountApi.sessions, meta: { silent: true } })

/** "Chrome on Android" from a user agent. Falls back to the first word of the UA. */
function device(ua: string): string {
  const browser = /Edg\//.test(ua)
    ? 'Edge'
    : /OPR\//.test(ua)
      ? 'Opera'
      : /Firefox\//.test(ua)
        ? 'Firefox'
        : /Chrome\//.test(ua)
          ? 'Chrome'
          : /Safari\//.test(ua)
            ? 'Safari'
            : ua.split(/[\s/]/)[0] || '?'
  const os = /Android/.test(ua) ? 'Android' : /iPhone|iPad/.test(ua) ? 'iOS' : /Windows/.test(ua) ? 'Windows' : /Mac OS X/.test(ua) ? 'macOS' : /Linux/.test(ua) ? 'Linux' : ''
  return os ? t('ops.profile.sessions.device', { browser, os }) : browser
}
const mobile = (ua: string) => /Android|iPhone|iPad|Mobile/.test(ua)

const revoke = useMutation({
  mutationFn: (s: Session) => accountApi.revokeSession(s.id),
  onSuccess: () => {
    void qc.invalidateQueries({ queryKey: ['me-sessions'] })
    toast.success(t('ops.profile.sessions.revoked'))
  },
})
async function ask(s: Session) {
  const ok = await confirm({
    title: t('ops.profile.sessions.revokeTitle', { device: device(s.user_agent) }),
    description: t('ops.profile.sessions.revokeBody'),
    confirmText: t('ops.profile.sessions.revoke'),
    destructive: true,
  })
  if (ok) revoke.mutate(s)
}
</script>

<template>
  <Card>
    <CardHeader>
      <CardTitle>{{ t('ops.profile.sessions.title') }}</CardTitle>
      <CardDescription>{{ t('ops.profile.sessions.subtitle') }}</CardDescription>
    </CardHeader>
    <CardContent>
      <QueryError v-if="q.error.value" :error="q.error.value" @retry="q.refetch()" />
      <div v-else-if="q.isPending.value" class="flex flex-col gap-2"><Skeleton v-for="i in 2" :key="i" class="h-14 rounded-lg" /></div>
      <ul v-else class="flex flex-col divide-y rounded-lg border">
        <li v-for="s in q.data.value" :key="s.id" class="flex items-center gap-3 px-3 py-3">
          <component :is="mobile(s.user_agent) ? Smartphone : Laptop" class="size-5 shrink-0 text-muted-foreground" aria-hidden="true" />
          <div class="min-w-0 flex-1">
            <p class="flex flex-wrap items-center gap-2 text-sm font-medium">
              <span class="truncate" :title="s.user_agent">{{ device(s.user_agent) }}</span>
              <span v-if="s.current" class="rounded-full bg-success/12 px-2 py-0.5 text-xs text-success ring-1 ring-success/25 ring-inset">{{ t('ops.profile.sessions.thisDevice') }}</span>
            </p>
            <p class="text-xs text-muted-foreground">
              <span class="font-mono">{{ s.ip }}</span> · {{ t('ops.profile.sessions.lastUsed', { when: fmt.relative(s.last_used_at) }) }}
            </p>
          </div>
          <Button
            v-if="!s.current"
            variant="ghost"
            size="sm"
            class="h-10 text-destructive sm:h-8"
            :aria-label="t('ops.profile.sessions.revokeFor', { device: device(s.user_agent) })"
            @click="ask(s)"
          >
            {{ t('ops.profile.sessions.revoke') }}
          </Button>
        </li>
      </ul>
    </CardContent>
  </Card>
</template>
