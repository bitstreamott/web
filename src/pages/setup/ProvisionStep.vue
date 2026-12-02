<script setup lang="ts">
import { CircleAlert, CircleCheck, LoaderCircle, Play, RotateCcw } from '@lucide/vue'
import { nextTick, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { ApiError } from '@/api/client'
import { errorMessage } from '@/api/errors'
import { setupApi } from '@/api/setup'
import type { SetupStepMessage, SetupStepRequest } from '@/api/types'
import { Button } from '@/components/ui/button'

/**
 * One install step run by the setup helper on this server (POST /setup/provision): a button, the live log
 * and the result. The install step restarts the panel, which cuts the stream; then this waits for the panel
 * to answer again and reads the step's result with action "last".
 */
const props = defineProps<{
  action: SetupStepRequest['action']
  params?: () => SetupStepRequest['params']
  code?: string
  label: string
}>()
const emit = defineEmits<{ done: [ok: boolean]; capacity: [c: NonNullable<SetupStepMessage['capacity']>] }>()
const { t } = useI18n()

const state = ref<'idle' | 'running' | 'waiting' | 'ok' | 'failed'>('idle')
const lines = ref<string[]>([])
const error = ref('')
const box = ref<HTMLElement | null>(null)

function push(l: string) {
  lines.value.push(l)
  if (lines.value.length > 300) lines.value.splice(0, lines.value.length - 300)
  void nextTick(() => box.value?.scrollTo({ top: box.value.scrollHeight }))
}

function end(ok: boolean, err?: string) {
  state.value = ok ? 'ok' : 'failed'
  error.value = ok ? '' : err || t('setup.run.failed')
  emit('done', ok)
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

/** The panel restarted (or the network blinked): wait for it, then ask for the result. */
async function recover() {
  state.value = 'waiting'
  for (let i = 0; i < 200; i++) {
    await sleep(3000)
    try {
      await setupApi.status()
      let last: SetupStepMessage['last']
      await setupApi.runStep({ action: 'last' }, (m: SetupStepMessage) => (last = m.last ?? last), props.code)
      if (!last || last.action !== props.action) continue
      if (last.running) continue
      lines.value = [...(last.lines ?? [])]
      return end(Boolean(last.ok), last.error)
    } catch {
      // still restarting
    }
  }
  end(false, t('setup.run.lost'))
}

async function run() {
  state.value = 'running'
  lines.value = []
  error.value = ''
  let finished = false
  try {
    await setupApi.runStep(
      { action: props.action, params: props.params?.() ?? {} },
      (m: SetupStepMessage) => {
        if (m.line !== undefined) push(m.line)
        if (m.capacity) emit('capacity', m.capacity)
        if (m.done) {
          finished = true
          end(Boolean(m.ok), m.error)
        }
      },
      props.code,
    )
  } catch (e) {
    // A refused request (wrong code, helper missing) is final; a cut stream is not.
    if (e instanceof ApiError && e.status > 0) return end(false, errorMessage(e))
  }
  if (!finished) await recover()
}
</script>

<template>
  <div class="flex flex-col gap-3">
    <div class="flex flex-wrap items-center gap-3">
      <Button v-if="state === 'idle'" type="button" @click="run"><Play aria-hidden="true" /> {{ label }}</Button>
      <Button v-else-if="state === 'failed'" type="button" variant="outline" @click="run"
        ><RotateCcw aria-hidden="true" /> {{ t('setup.run.retry') }}</Button
      >
      <p v-if="state === 'running'" class="flex items-center gap-2 text-sm" role="status">
        <LoaderCircle class="size-4 animate-spin" aria-hidden="true" /> {{ t('setup.run.running') }}
      </p>
      <p v-else-if="state === 'waiting'" class="flex items-center gap-2 text-sm" role="status">
        <LoaderCircle class="size-4 animate-spin" aria-hidden="true" /> {{ t('setup.run.waiting') }}
      </p>
      <p v-else-if="state === 'ok'" class="flex items-center gap-2 text-sm font-medium text-primary" role="status">
        <CircleCheck class="size-4" aria-hidden="true" /> {{ t('setup.run.ok') }}
      </p>
    </div>
    <p
      v-if="state === 'failed'"
      role="alert"
      class="flex items-start gap-2 rounded-lg bg-destructive/10 px-3 py-2.5 text-sm text-destructive"
    >
      <CircleAlert class="mt-0.5 size-4 shrink-0" aria-hidden="true" /> {{ error }}
    </p>
    <div v-if="lines.length" class="flex flex-col gap-1">
      <span class="text-xs text-muted-foreground">{{ t('setup.run.log') }}</span>
      <pre
        ref="box"
        class="max-h-64 overflow-auto rounded-lg border bg-muted/40 p-3 font-mono text-xs leading-relaxed whitespace-pre-wrap"
        aria-live="off"
        >{{ lines.join('\n') }}</pre>
    </div>
  </div>
</template>
