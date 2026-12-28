<script setup lang="ts">
import { Circle, CircleCheck, CircleX, LoaderCircle } from '@lucide/vue'
import { useMutation, useQuery, useQueryClient } from '@tanstack/vue-query'
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { RouterLink } from 'vue-router'
import { opsNodesApi } from '@/api/ops'
import type { NodeSetup } from '@/api/types'
import CopyField from '@/components/common/CopyField.vue'
import QueryError from '@/components/common/QueryError.vue'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'

/** Follows a server being added: each step, what is missing by hand, the install log and a retry of the step that stopped. */
const props = defineProps<{ id: number }>()
const emit = defineEmits<{ close: []; again: [setup: NodeSetup] }>()
const { t, te } = useI18n()
const qc = useQueryClient()

const q = useQuery({
  queryKey: computed(() => ['node-setups', props.id]),
  queryFn: () => opsNodesApi.setup(props.id),
  refetchInterval: (x) => (x.state.data?.step === 'done' ? false : 2000),
  meta: { silent: true },
})
const s = computed(() => q.data.value)
watch(
  () => s.value?.step,
  () => void qc.invalidateQueries({ queryKey: ['nodes'] }),
)

const STEPS = ['install', 'join', 'dns', 'certs', 'check'] as const
const at = computed(() => (s.value?.step === 'done' ? STEPS.length : STEPS.indexOf(s.value?.step as (typeof STEPS)[number])))
const count = (step: string) => {
  const ds = s.value?.domains ?? []
  if (!ds.length || (step !== 'dns' && step !== 'certs')) return ''
  const n = ds.filter((d) => (step === 'dns' ? d.dns === 'ok' : d.certificate === 'valid' || d.certificate === 'manual')).length
  return t('ops.nodes.setup.of', { n, total: ds.length })
}
const byHand = computed(() => (s.value?.step === 'dns' ? s.value.domains.filter((d) => d.dns === 'manual') : []))
const failure = computed(() => {
  const c = s.value?.failed
  if (!c) return ''
  const key = `ops.nodes.ssh.err.${c}`
  return te(key) ? t(key) : t('ops.nodes.ssh.err.ssh_failed')
})

// The log is read only while it is open.
const showLog = ref(false)
const lines = ref<string[]>([])
let timer: ReturnType<typeof setTimeout> | undefined
onBeforeUnmount(() => clearTimeout(timer))
async function readLog() {
  if (!showLog.value || !s.value) return
  try {
    const j = await opsNodesApi.sshInstallStatus(s.value.job_id, lines.value.length)
    lines.value.push(...j.lines)
    if (j.state !== 'running') return
  } catch {
    if (!lines.value.length) lines.value = [t('ops.nodes.setup.logGone')]
    return
  }
  timer = setTimeout(() => void readLog(), 2000)
}
function toggleLog() {
  clearTimeout(timer)
  showLog.value = !showLog.value
  lines.value = []
  void readLog()
}

const retry = useMutation({ mutationFn: () => opsNodesApi.retrySetup(props.id), onSuccess: (x) => qc.setQueryData(['node-setups', props.id], x) })
const dismiss = useMutation({
  mutationFn: () => opsNodesApi.closeSetup(props.id),
  onSuccess: () => {
    void qc.invalidateQueries({ queryKey: ['node-setups'] })
    emit('close')
  },
})
</script>

<template>
  <QueryError v-if="q.isError.value && !s" compact :error="q.error.value" @retry="q.refetch()" />
  <Skeleton v-else-if="!s" class="h-48 w-full" />
  <div v-else class="space-y-4">
    <p v-if="s.step === 'done'" class="text-sm font-medium" role="status">{{ t('ops.nodes.setup.done', { name: s.name }) }}</p>
    <ol class="divide-y rounded-lg border" aria-live="polite">
      <li v-for="(step, i) in STEPS" :key="step" class="flex items-center gap-3 px-3 py-2.5 text-sm">
        <CircleCheck v-if="i < at" class="size-4 shrink-0 text-success" aria-hidden="true" />
        <CircleX v-else-if="i === at && s.failed" class="size-4 shrink-0 text-destructive" aria-hidden="true" />
        <LoaderCircle v-else-if="i === at" class="size-4 shrink-0 animate-spin" aria-hidden="true" />
        <Circle v-else class="size-4 shrink-0 text-muted-foreground/50" aria-hidden="true" />
        <span :class="['min-w-0 flex-1', i > at && 'text-muted-foreground', i === at && 'font-medium']">{{ t(`ops.nodes.setup.steps.${step}`) }}</span>
        <span class="shrink-0 text-xs text-muted-foreground tabular">{{ i <= at ? count(step) : '' }}</span>
      </li>
    </ol>

    <div v-if="s.failed" role="alert" class="space-y-1 rounded-lg bg-destructive/10 px-3 py-2.5 text-sm">
      <p class="text-destructive">{{ failure }}</p>
      <p v-if="s.error" class="font-mono text-xs break-words text-muted-foreground">{{ s.error }}</p>
      <p v-if="s.node_id" class="text-[13px] text-muted-foreground">{{ t('ops.nodes.setup.safe') }}</p>
    </div>

    <div v-if="byHand.length && !s.failed" class="space-y-3 rounded-lg border bg-muted/40 p-3">
      <p class="text-sm">{{ t('ops.nodes.setup.byHand') }}</p>
      <template v-for="d in byHand" :key="d.domain">
        <CopyField v-for="ip in s.ips" :key="ip" :label="`${ip.includes(':') ? 'AAAA' : 'A'} ${d.domain}`" :value="ip" mono />
      </template>
    </div>

    <pre
      v-if="showLog"
      class="max-h-72 overflow-auto rounded-lg bg-muted p-3 font-mono text-xs whitespace-pre-wrap"
      :aria-label="t('ops.nodes.ssh.log')"
      tabindex="0"
    >{{ lines.join('\n') }}</pre>

    <div class="flex flex-wrap gap-2">
      <Button v-if="s.failed && s.step === 'install'" class="h-10 md:h-8" @click="emit('again', s)">{{ t('ops.nodes.setup.again') }}</Button>
      <Button v-else-if="s.failed" class="h-10 md:h-8" :disabled="retry.isPending.value" @click="retry.mutate()">{{ t('ops.nodes.setup.retry') }}</Button>
      <Button v-if="s.node_id" as-child variant="outline" class="h-10 md:h-8">
        <RouterLink :to="`/nodes/${s.node_id}`" @click="emit('close')">{{ t('ops.nodes.setup.open') }}</RouterLink>
      </Button>
      <Button variant="outline" class="h-10 md:h-8" :aria-expanded="showLog" @click="toggleLog">{{ t(showLog ? 'ops.nodes.setup.hideLog' : 'ops.nodes.setup.showLog') }}</Button>
      <Button v-if="s.failed" variant="ghost" class="h-10 md:h-8" :disabled="dismiss.isPending.value" @click="dismiss.mutate()">{{ t('ops.nodes.setup.dismiss') }}</Button>
    </div>
  </div>
</template>
