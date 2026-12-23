<script setup lang="ts">
import { LoaderCircle } from '@lucide/vue'
import { useMutation, useQueryClient } from '@tanstack/vue-query'
import { useIntervalFn } from '@vueuse/core'
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { errorMessage } from '@/api/errors'
import { opsNodesApi } from '@/api/ops'
import type { Node, NodeRollout } from '@/api/types'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Progress } from '@/components/ui/progress'
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group'
import { confirm } from '@/composables/useConfirm'
import { useFormat } from '@/composables/useFormat'

// Gradual update: a new version of the server waits, or both run while
// viewers move from the old one to the new one.
const props = defineProps<{ node: Node; update: NodeRollout }>()
const { t, locale } = useI18n()
const fmt = useFormat()
const qc = useQueryClient()

const ready = computed(() => props.update.state === 'ready')
const total = computed(() => props.update.viewers_new + props.update.viewers_old)
const pct = computed(() => (total.value ? (props.update.viewers_new / total.value) * 100 : 100))

// The panel clock, not the browser's: that is the one the time follows.
const now = ref(new Date())
useIntervalFn(() => (now.value = new Date()), 10_000)
const inPanelZone = (d: Date, o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat(locale.value, { ...o, timeZone: props.update.timezone }).format(d)
const clock = computed(() => t('rollout.clock', { tz: props.update.timezone, time: inPanelZone(now.value, { hour: '2-digit', minute: '2-digit' }) }))
const finishText = computed(() =>
  props.update.finish_at
    ? t('rollout.finishAt', { when: inPanelZone(new Date(props.update.finish_at), { dateStyle: 'short', timeStyle: 'short' }), tz: props.update.timezone })
    : t('rollout.finishNone'),
)

const when = ref<'wait' | 'at'>('wait')
const time = ref('04:00')
const editing = ref(false)
const finishTime = computed(() => (when.value === 'at' ? time.value : null))
const timeOk = computed(() => when.value === 'wait' || /^\d\d:\d\d$/.test(time.value))

const run = useMutation({
  mutationFn: (call: () => Promise<Node>) => call(),
  onSuccess: (n) => {
    editing.value = false
    qc.setQueryData(['node', props.node.id], n)
    void qc.invalidateQueries({ queryKey: ['nodes'] })
  },
  meta: { silent: true },
})
const id = () => props.node.id
const start = () => run.mutate(() => opsNodesApi.rolloutStart(id(), finishTime.value))
const save = () => run.mutate(() => opsNodesApi.rolloutSchedule(id(), finishTime.value))
function edit() {
  when.value = props.update.finish_at ? 'at' : 'wait'
  if (props.update.finish_at) time.value = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: props.update.timezone }).format(new Date(props.update.finish_at))
  editing.value = true
}
async function discard() {
  if (await confirm({ title: t('rollout.discardTitle'), description: t('rollout.discardBody'), confirmText: t('rollout.discard'), destructive: true })) run.mutate(() => opsNodesApi.rolloutDiscard(id()))
}
async function finish() {
  if (await confirm({ title: t('rollout.nowTitle'), description: t('rollout.nowBody', { n: fmt.number(props.update.viewers_old) }), confirmText: t('rollout.now'), destructive: true })) run.mutate(() => opsNodesApi.rolloutFinish(id()))
}
async function revert() {
  if (await confirm({ title: t('rollout.revertTitle'), description: t('rollout.revertBody', { from: props.update.from_version }), confirmText: t('rollout.revert') })) run.mutate(() => opsNodesApi.rolloutRevert(id()))
}
</script>

<template>
  <Card class="mb-6 border-primary/40">
    <CardHeader>
      <CardTitle><h2>{{ t(ready ? 'rollout.readyTitle' : 'rollout.title') }}</h2></CardTitle>
      <CardDescription>
        <span class="font-mono text-xs">{{ t('rollout.versions', { from: update.from_version || '-', to: update.to_version || '-' }) }}</span>
        <span v-if="ready" class="mt-1 block">{{ t('rollout.readyHint') }}</span>
      </CardDescription>
    </CardHeader>
    <CardContent class="flex flex-col gap-4">
      <div v-if="!ready" class="flex flex-col gap-2">
        <p class="text-sm font-medium">{{ t('rollout.progress', { n: fmt.number(update.viewers_new), total: fmt.number(total) }) }}</p>
        <Progress :model-value="pct" :aria-label="t('rollout.title')" />
        <p class="text-sm text-muted-foreground">{{ t('rollout.old', { viewers: fmt.number(update.viewers_old), channels: fmt.number(update.channels_old) }) }}</p>
        <p v-if="!editing" class="text-sm">{{ finishText }}</p>
      </div>
      <p v-if="!update.online" role="status" class="text-sm text-warning-foreground dark:text-warning">{{ t('rollout.offline') }}</p>
      <p v-if="update.error" role="alert" class="text-sm text-destructive">{{ t('rollout.failed') }}</p>

      <fieldset v-if="ready || editing" class="flex flex-col gap-3">
        <legend class="mb-2 text-sm font-medium">{{ t('rollout.end') }}</legend>
        <RadioGroup v-model="when" class="gap-3">
          <label v-for="k in (['wait', 'at'] as const)" :key="k" class="flex items-start gap-3 text-sm">
            <RadioGroupItem :value="k" class="mt-0.5" />
            <span>
              <span class="font-medium">{{ t(`rollout.${k}`) }}</span>
              <span class="block text-muted-foreground">{{ t(`rollout.${k}Hint`) }}</span>
            </span>
          </label>
        </RadioGroup>
        <div v-if="when === 'at'" class="flex flex-col gap-1 pl-7">
          <Input v-model="time" type="time" class="h-10 w-32 md:h-9" :aria-label="t('rollout.time')" />
          <p class="text-xs text-muted-foreground">{{ clock }}</p>
        </div>
      </fieldset>

      <p v-if="run.isError.value" role="alert" class="text-sm text-destructive">{{ errorMessage(run.error.value) }}</p>
      <div class="flex flex-wrap gap-2">
        <template v-if="ready">
          <Button type="button" :disabled="run.isPending.value || !update.online || !timeOk" @click="start">
            <LoaderCircle v-if="run.isPending.value" class="animate-spin" aria-hidden="true" />
            {{ t(run.isPending.value ? 'rollout.starting' : 'rollout.start') }}
          </Button>
          <Button type="button" variant="outline" :disabled="run.isPending.value" @click="discard">{{ t('rollout.discard') }}</Button>
        </template>
        <template v-else>
          <Button v-if="editing" type="button" :disabled="run.isPending.value || !timeOk" @click="save">{{ t('rollout.save') }}</Button>
          <Button v-else type="button" variant="outline" :disabled="run.isPending.value" @click="edit">{{ t('rollout.change') }}</Button>
          <Button type="button" variant="outline" :disabled="run.isPending.value" @click="finish">{{ t('rollout.now') }}</Button>
          <Button type="button" variant="outline" :disabled="run.isPending.value" @click="revert">{{ t('rollout.revert') }}</Button>
        </template>
      </div>
    </CardContent>
  </Card>
</template>
