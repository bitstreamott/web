<script setup lang="ts">
import { RotateCw } from '@lucide/vue'
import { useQuery } from '@tanstack/vue-query'
import { refDebounced } from '@vueuse/core'
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { logsApi } from '@/api/logs'
import QueryError from '@/components/common/QueryError.vue'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Skeleton } from '@/components/ui/skeleton'

/** Raw log files read as they are on disk: the access log of the panel and APIs, and the PostgreSQL log. Admins only. */
const { t } = useI18n()
const source = ref<'access' | 'postgres'>('access')
const file = ref('')
const lines = ref('500')
const search = ref('')
const q = refDebounced(search, 400)
watch(source, () => (file.value = ''))

const log = useQuery({
  queryKey: computed(() => ['logs', 'raw', source.value, file.value, lines.value, q.value]),
  queryFn: () => logsApi.raw({ source: source.value, file: file.value || undefined, lines: Number(lines.value), q: q.value || undefined }),
  meta: { silent: true },
})
const text = computed(() => log.data.value?.lines.join('\n') ?? '')
</script>

<template>
  <div class="flex flex-col gap-4">
    <p class="text-sm text-muted-foreground">{{ t(`logs.raw.hint.${source}`) }}</p>
    <div class="flex flex-wrap items-end gap-2">
      <Select v-model="source">
        <SelectTrigger class="w-44" :aria-label="t('logs.raw.source')"><SelectValue /></SelectTrigger>
        <SelectContent>
          <SelectItem value="access">{{ t('logs.raw.access') }}</SelectItem>
          <SelectItem value="postgres">{{ t('logs.raw.postgres') }}</SelectItem>
        </SelectContent>
      </Select>
      <Select v-if="log.data.value?.files.length" :model-value="file || log.data.value.file" @update:model-value="(v) => (file = String(v))">
        <SelectTrigger class="w-64 font-mono text-[13px]" :aria-label="t('logs.raw.file')"><SelectValue /></SelectTrigger>
        <SelectContent>
          <SelectItem v-for="f in log.data.value.files" :key="f" :value="f" class="font-mono text-[13px]">{{ f }}</SelectItem>
        </SelectContent>
      </Select>
      <Select v-model="lines">
        <SelectTrigger class="w-36" :aria-label="t('logs.raw.lines')"><SelectValue /></SelectTrigger>
        <SelectContent>
          <SelectItem v-for="n in ['200', '500', '2000', '5000']" :key="n" :value="n">{{ t('logs.raw.lastLines', { n }) }}</SelectItem>
        </SelectContent>
      </Select>
      <Input v-model="search" class="w-56" :placeholder="t('logs.raw.search')" :aria-label="t('logs.raw.search')" />
      <Button variant="outline" :disabled="log.isFetching.value" @click="log.refetch()">
        <RotateCw :class="log.isFetching.value && 'animate-spin'" aria-hidden="true" /> {{ t('logs.raw.refresh') }}
      </Button>
    </div>
    <QueryError v-if="log.error.value" :error="log.error.value" @retry="log.refetch()" />
    <Skeleton v-else-if="log.isPending.value" class="h-96 w-full" />
    <p v-else-if="log.data.value?.problem" class="rounded-lg bg-muted/50 px-3 py-2.5 text-sm">
      {{ t(`logs.raw.problem.${log.data.value.problem}.${source}`) }}
    </p>
    <p v-else-if="!text" class="rounded-lg bg-muted/50 px-3 py-2.5 text-sm">{{ t('logs.raw.empty') }}</p>
    <pre
      v-else
      class="scrollbar-thin max-h-[70vh] overflow-auto rounded-lg border bg-muted/30 p-3 font-mono text-xs leading-relaxed whitespace-pre"
      tabindex="0"
      :aria-label="t('logs.raw.content')"
      >{{ text }}</pre
    >
  </div>
</template>
