<script setup lang="ts">
import { useMutation, useQuery, useQueryClient } from '@tanstack/vue-query'
import { ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { toast } from 'vue-sonner'
import { errorMessage } from '@/api/errors'
import { logsApi } from '@/api/logs'
import type { LogSettings } from '@/api/types'
import QueryError from '@/components/common/QueryError.vue'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'
import { Switch } from '@/components/ui/switch'

/** Logs > Settings: retention, detection limits and actions, VOD open limit, AI limits and digest. */
const { t } = useI18n()
const qc = useQueryClient()
const q = useQuery({ queryKey: ['logs', 'settings'], queryFn: logsApi.settings, meta: { silent: true } })
const form = ref<Required<LogSettings> | null>(null)
watch(q.data, (v) => (form.value = v ? (structuredClone(v) as Required<LogSettings>) : null), { immediate: true })

const save = useMutation({
  mutationFn: () => logsApi.updateSettings(form.value!),
  onSuccess: (v) => {
    qc.setQueryData(['logs', 'settings'], v)
    toast.success(t('logs.settings.saved'))
  },
  onError: (e) => toast.error(errorMessage(e)),
})

const families = ['client', 'stream', 'ondemand', 'panel', 'system', 'detect', 'ai']
const restreamKeys = ['continuous_hours', 'max_concurrent', 'max_ips', 'steady_hours'] as const
const theftKeys = ['per_hour', 'per_day', 'seq_run', 'rapid_gap_s', 'info_per_hour', 'full_lists', 'max_ips', 'parallel_opens', 'fast_mb', 'fast_mbps'] as const
const inputClass =
  'h-9 w-28 rounded-lg border border-input bg-card px-2 text-sm tabular outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 dark:bg-input/30'
</script>

<template>
  <QueryError v-if="q.isError.value" :error="q.error.value" @retry="q.refetch()" />
  <div v-else-if="!form" class="grid gap-4 md:grid-cols-2"><Skeleton v-for="i in 4" :key="i" class="h-56" /></div>
  <form v-else class="space-y-4" @submit.prevent="save.mutate()">
    <div class="grid gap-4 lg:grid-cols-2">
      <Card v-for="kind in ['restream', 'theft'] as const" :key="kind">
        <CardHeader><CardTitle>{{ t(`logs.settings.${kind}`) }}</CardTitle></CardHeader>
        <CardContent class="space-y-3 text-sm">
          <label class="flex items-center justify-between gap-3">{{ t('logs.settings.notifyScore') }}<input v-model.number="form[kind].notify_score" type="number" min="1" max="100" :class="inputClass" /></label>
          <label class="flex items-center justify-between gap-3">{{ t('logs.settings.markScore') }}<input v-model.number="form[kind].mark_score" type="number" min="1" max="100" :class="inputClass" /></label>
          <label class="flex items-center justify-between gap-3">{{ t('logs.settings.autoDisable') }}<Switch v-model="form[kind].auto_disable" /></label>
          <label class="flex items-center justify-between gap-3">{{ t('logs.settings.autoDisableHours') }}<input v-model.number="form[kind].auto_disable_hours" type="number" min="1" max="720" :class="inputClass" /></label>
          <hr />
          <template v-if="kind === 'restream'">
            <label v-for="k in restreamKeys" :key="k" class="flex items-center justify-between gap-3">{{ t(`logs.settings.limit.${k}`) }}<input v-model.number="form.restream[k]" type="number" min="0" step="any" :class="inputClass" /></label>
          </template>
          <template v-else>
            <label v-for="k in theftKeys" :key="k" class="flex items-center justify-between gap-3">{{ t(`logs.settings.limit.${k}`) }}<input v-model.number="form.theft[k]" type="number" min="0" step="any" :class="inputClass" /></label>
          </template>
        </CardContent>
      </Card>
      <Card>
        <CardHeader><CardTitle>{{ t('logs.settings.vod') }}</CardTitle></CardHeader>
        <CardContent class="space-y-3 text-sm">
          <label class="flex items-center justify-between gap-3">{{ t('logs.settings.vodOpens') }}<input v-model.number="form.vod_opens_per_hour" type="number" min="0" :class="inputClass" /></label>
          <p class="text-xs text-muted-foreground">{{ t('logs.settings.vodOpensHelp') }}</p>
          <p class="text-xs text-muted-foreground">{{ t('logs.settings.signersHelp', { n: form.signers?.length ?? 0 }) }}</p>
        </CardContent>
      </Card>
      <Card>
        <CardHeader><CardTitle>{{ t('logs.settings.ai') }}</CardTitle></CardHeader>
        <CardContent class="space-y-3 text-sm">
          <label class="flex items-center justify-between gap-3">{{ t('logs.settings.maxTokens') }}<input v-model.number="form.ai.max_output_tokens" type="number" min="200" max="8000" :class="inputClass" /></label>
          <label class="flex items-center justify-between gap-3">{{ t('logs.settings.budget') }}<input v-model.number="form.ai.daily_token_budget" type="number" min="1000" :class="inputClass" /></label>
          <label class="flex items-center justify-between gap-3">{{ t('logs.settings.digest') }}<Switch v-model="form.ai.digest" /></label>
          <label class="flex items-center justify-between gap-3">{{ t('logs.settings.digestHour') }}<input v-model.number="form.ai.digest_hour" type="number" min="0" max="23" :class="inputClass" /></label>
        </CardContent>
      </Card>
      <Card class="lg:col-span-2">
        <CardHeader><CardTitle>{{ t('logs.settings.retention') }}</CardTitle></CardHeader>
        <CardContent class="grid gap-3 text-sm sm:grid-cols-2 lg:grid-cols-4">
          <label v-for="f in families" :key="f" class="flex items-center justify-between gap-3">{{ t(`logs.family.${f}`) }}<input v-model.number="form.retention_days[f]" type="number" min="1" max="3650" :class="inputClass" /></label>
          <label class="flex items-center justify-between gap-3">{{ t('logs.settings.auditDays') }}<input v-model.number="form.audit_days" type="number" min="7" max="3650" :class="inputClass" /></label>
        </CardContent>
      </Card>
    </div>
    <Button type="submit" :disabled="save.isPending.value">{{ t('logs.settings.save') }}</Button>
  </form>
</template>
