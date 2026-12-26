<script setup lang="ts">
import { CircleCheck, CircleX, Download, LoaderCircle } from '@lucide/vue'
import { useMutation, useQueryClient } from '@tanstack/vue-query'
import { useIntervalFn } from '@vueuse/core'
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { opsNodesApi } from '@/api/ops'
import type { Node } from '@/api/types'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { confirm } from '@/composables/useConfirm'
import { useFormat } from '@/composables/useFormat'

/** The ffmpeg versions of the server and the ones that can be added. */
const props = defineProps<{ node: Node }>()
const { t } = useI18n()
const fmt = useFormat()
const qc = useQueryClient()

const setup = computed(() => props.node.inventory?.ffmpeg_install)
const job = computed(() => setup.value?.job)
const installed = computed(() => props.node.inventory?.ffmpeg ?? [])
const missing = computed(() => (setup.value?.versions ?? []).filter((v) => !installed.value.some((f) => f.label === v)).reverse())
const offline = computed(() => props.node.status !== 'online')

// Between the click and the first report of the server.
const asked = ref<{ version: string; at: number; before?: string } | null>(null)
const waiting = computed(() => (asked.value && job.value?.at === asked.value.before ? asked.value.version : ''))
const running = computed(() => waiting.value || (job.value?.state === 'running' ? job.value.version : ''))
useIntervalFn(() => {
  if (asked.value && Date.now() - asked.value.at > 60_000) asked.value = null
  if (running.value) void qc.invalidateQueries({ queryKey: ['node', props.node.id], exact: true })
}, 3000)

const install = useMutation({
  mutationFn: (version: string) => opsNodesApi.installFfmpeg(props.node.id, version),
  onSuccess: (_, version) => (asked.value = { version, at: Date.now(), before: job.value?.at }),
})
async function onInstall(v: string) {
  const ok = await confirm({ title: t('ops.nodes.ffmpeg.confirmTitle', { v }), description: t(v === '4.4' ? 'ops.nodes.ffmpeg.confirmBuild' : 'ops.nodes.ffmpeg.confirmBody'), confirmText: t('ops.nodes.ffmpeg.install') })
  if (ok) install.mutate(v)
}
</script>

<template>
  <Card class="mb-6">
    <CardHeader>
      <CardTitle><h2>{{ t('ops.nodes.ffmpeg.title') }}</h2></CardTitle>
      <CardDescription>{{ t('ops.nodes.ffmpeg.hint') }}</CardDescription>
    </CardHeader>
    <CardContent class="space-y-3">
      <ul class="divide-y rounded-lg border">
        <li v-for="f in installed" :key="f.label" class="flex min-h-12 items-center gap-3 px-3 py-2 text-sm">
          <span class="min-w-0 flex-1"><span class="font-medium">FFmpeg {{ f.label }}</span> <span class="break-all text-muted-foreground">{{ f.version }}</span></span>
          <span class="flex shrink-0 items-center gap-1.5 text-success"><CircleCheck class="size-4" aria-hidden="true" /> {{ t('ops.nodes.ffmpeg.installed') }}</span>
        </li>
        <li v-for="v in missing" :key="v" class="flex min-h-12 items-center gap-3 px-3 py-2 text-sm">
          <span class="min-w-0 flex-1 font-medium">FFmpeg {{ v }}</span>
          <span v-if="running === v" class="flex shrink-0 items-center gap-1.5 text-muted-foreground" role="status">
            <LoaderCircle class="size-4 animate-spin" aria-hidden="true" /> {{ t('ops.nodes.ffmpeg.installing') }}
          </span>
          <Button v-else variant="outline" size="sm" class="h-10 shrink-0 md:h-8" :aria-label="t('ops.nodes.ffmpeg.installOne', { v })" :disabled="offline || !!running || install.isPending.value" @click="onInstall(v)">
            <Download /> {{ t('ops.nodes.ffmpeg.install') }}
          </Button>
        </li>
      </ul>
      <p v-if="job?.state === 'error' && !running" class="flex items-start gap-1.5 rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm" role="alert">
        <CircleX class="mt-0.5 size-4 shrink-0" aria-hidden="true" />
        <span>{{ t('ops.nodes.ffmpeg.failed', { v: job.version, when: fmt.dateTime(job.at) }) }} <span class="break-all text-muted-foreground">{{ job.error }}</span></span>
      </p>
      <p v-if="!setup" class="text-sm text-muted-foreground">{{ t('ops.nodes.ffmpeg.unavailable') }}</p>
      <p v-else-if="offline" class="text-sm text-muted-foreground">{{ t('ops.nodes.sys.offline') }}</p>
    </CardContent>
  </Card>
</template>
