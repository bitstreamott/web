<script setup lang="ts">
import { RefreshCw } from '@lucide/vue'
import { useQuery } from '@tanstack/vue-query'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { modulesApi } from '@/api/modules'
import type { Module } from '@/api/types'
import QueryError from '@/components/common/QueryError.vue'
import ResponsiveDialog from '@/components/common/ResponsiveDialog.vue'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { useFormat } from '@/composables/useFormat'
import { packageList } from './words'

/** Counters since the control started, plus the module log. */
const props = defineProps<{ module: Module | null }>()
const emit = defineEmits<{ close: [] }>()
const { t } = useI18n()
const fmt = useFormat()

const open = computed({ get: () => props.module !== null, set: (v) => !v && emit('close') })
const enabled = computed(() => props.module !== null)
const health = useQuery({ queryKey: computed(() => ['modules', 'health', props.module?.id]), queryFn: () => modulesApi.health(props.module!.id), enabled, meta: { silent: true } })
const logs = useQuery({ queryKey: computed(() => ['modules', 'logs', props.module?.id]), queryFn: () => modulesApi.logs(props.module!.id), enabled, meta: { silent: true } })
const h = computed(() => health.data.value)
const rows = computed(() => (h.value ? [['total', h.value.total] as const, ...Object.entries(h.value.hooks)] : []))
function refresh() {
  void health.refetch()
  void logs.refetch()
}
const levelCls: Record<string, string> = { error: 'text-destructive', warn: 'text-warning-foreground dark:text-warning', debug: 'text-muted-foreground', info: '' }
</script>

<template>
  <ResponsiveDialog v-model:open="open" :title="module ? t('modules.healthDlg.title', { name: module.name }) : ''" class="sm:max-w-2xl">
    <div class="flex flex-col gap-4 text-sm">
      <div class="flex items-center justify-between gap-2">
        <p class="text-muted-foreground">
          <template v-if="h?.started_at">{{ t('modules.healthDlg.since', { when: fmt.relative(h.started_at) }) }}</template>
          <template v-else-if="h">{{ t('modules.healthDlg.notRunning') }}</template>
        </p>
        <Button variant="outline" size="sm" @click="refresh"><RefreshCw /> {{ t('modules.healthDlg.refresh') }}</Button>
      </div>
      <QueryError v-if="health.error.value" compact :error="health.error.value" @retry="health.refetch()" />
      <Skeleton v-else-if="!h" class="h-24" />
      <template v-else>
        <dl class="grid grid-cols-2 gap-3">
          <div class="rounded-lg border p-3"><dt class="text-muted-foreground">{{ t('modules.healthDlg.restarts') }}</dt><dd class="text-lg font-semibold tabular">{{ h.restarts }}</dd></div>
          <div class="rounded-lg border p-3"><dt class="text-muted-foreground">{{ t('modules.healthDlg.failures') }}</dt><dd class="text-lg font-semibold tabular">{{ h.consecutive_failures }}</dd></div>
        </dl>
        <div v-if="h.last_error" class="rounded-lg bg-destructive/10 p-3 text-destructive">
          <p class="font-medium">{{ t('modules.healthDlg.lastError') }}<span v-if="h.last_error_at" class="font-normal"> · {{ fmt.relative(h.last_error_at) }}</span></p>
          <p class="mt-1 font-mono text-xs break-all">{{ h.last_error }}</p>
        </div>
        <div class="overflow-x-auto">
          <table class="w-full text-left">
            <thead class="text-xs text-muted-foreground">
              <tr>
                <th class="py-1 pr-3 font-medium">{{ t('modules.healthDlg.kind') }}</th>
                <th class="py-1 pr-3 text-right font-medium">{{ t('modules.healthDlg.calls') }}</th>
                <th class="py-1 pr-3 text-right font-medium">{{ t('modules.healthDlg.errors') }}</th>
                <th class="py-1 pr-3 text-right font-medium">{{ t('modules.healthDlg.timeouts') }}</th>
                <th class="py-1 text-right font-medium">{{ t('modules.healthDlg.p95') }}</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="[kind, s] in rows" :key="kind" class="border-t">
                <td class="py-1.5 pr-3 font-mono text-xs">{{ kind }}</td>
                <td class="py-1.5 pr-3 text-right tabular">{{ fmt.number(s.calls) }}</td>
                <td class="py-1.5 pr-3 text-right tabular">{{ fmt.number(s.errors) }}</td>
                <td class="py-1.5 pr-3 text-right tabular">{{ fmt.number(s.timeouts) }}</td>
                <td class="py-1.5 text-right tabular">{{ s.p95_ms.toFixed(1) }}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </template>
      <section v-if="module?.python_packages.length">
        <h3 class="font-medium">{{ t('modules.healthDlg.packages') }}</h3>
        <p :class="module.python_packages_installed ? 'text-muted-foreground' : 'text-destructive'">
          {{ t(module.python_packages_installed ? 'modules.healthDlg.packagesOk' : 'modules.healthDlg.packagesMissing') }}
        </p>
        <p class="mt-1 font-mono text-xs break-words">{{ packageList(module) }}</p>
      </section>
      <section>
        <h3 class="font-medium">{{ t('modules.healthDlg.logs') }}</h3>
        <QueryError v-if="logs.error.value" compact :error="logs.error.value" @retry="logs.refetch()" />
        <p v-else-if="logs.data.value && !logs.data.value.data.length" class="mt-1 text-muted-foreground">{{ t('modules.healthDlg.noLogs') }}</p>
        <ol v-else class="mt-1 max-h-72 overflow-y-auto rounded-lg border bg-muted/30 p-2 font-mono text-xs">
          <li v-for="(l, i) in logs.data.value?.data ?? []" :key="i" :class="['py-0.5 break-all', levelCls[l.level]]">
            <time :datetime="l.at" class="text-muted-foreground">{{ fmt.dateTime(l.at) }}</time> {{ l.level }} {{ l.msg }}
          </li>
        </ol>
      </section>
    </div>
  </ResponsiveDialog>
</template>
