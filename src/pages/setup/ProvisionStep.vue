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
/** Logs of the earlier tries, kept on screen above the current one. */
const past = ref<{ lines: string[]; ok: boolean }[]>([])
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

/** Console colors: steps of the installer, warnings, errors. */
function lineCls(l: string) {
  if (/^error|failed|cannot|"ok": false/i.test(l)) return 'text-red-400'
  if (/^warning|^warn:/i.test(l)) return 'text-amber-300'
  if (l.startsWith('==>')) return 'font-semibold text-emerald-400'
  return ''
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

/** What the helper has for the last step ("last" answers at once, also while a step runs). */
async function readLast() {
  let last: SetupStepMessage['last']
  await setupApi.runStep({ action: 'last' }, (m: SetupStepMessage) => (last = m.last ?? last), props.code)
  return last?.action === props.action ? last : undefined
}

function showLines(got: string[]) {
  lines.value = [...got]
  void nextTick(() => box.value?.scrollTo({ top: box.value.scrollHeight }))
}

/** The panel restarted (or the network blinked): wait for it, then ask for the result. */
async function recover() {
  state.value = 'waiting'
  for (let i = 0; i < 200; i++) {
    await sleep(3000)
    try {
      await setupApi.status()
      const last = await readLast()
      if (!last || last.running) continue
      if ((last.lines?.length ?? 0) >= lines.value.length) showLines(last.lines ?? [])
      return end(Boolean(last.ok), last.error)
    } catch {
      // still restarting
    }
  }
  end(false, t('setup.run.lost'))
}

async function run() {
  if (lines.value.length) past.value.push({ lines: lines.value, ok: state.value === 'ok' })
  state.value = 'running'
  lines.value = []
  error.value = ''
  let done: SetupStepMessage | undefined
  // Some networks (antivirus web shields, ISP proxies on plain http) hold a streamed answer until it
  // ends. When the stream is quiet for 3 s, read the lines so far from the helper every 2 s. Once that
  // happens the stream lines are ignored, so a late burst does not show them twice.
  let heard = Date.now()
  let polled = false
  let busy = false
  const tick = async () => {
    if (busy || Date.now() - heard < 3000) return
    busy = true
    try {
      const last = await readLast()
      const got = last?.lines ?? []
      if (state.value === 'running' && last?.running && got.length && got.at(-1) !== lines.value.at(-1)) {
        polled = true
        showLines(got)
      }
    } catch {
      // the panel may be restarting; recover() takes over
    } finally {
      busy = false
    }
  }
  const poll = setInterval(() => void tick(), 2000)
  try {
    await setupApi.runStep(
      { action: props.action, params: props.params?.() ?? {} },
      (m: SetupStepMessage) => {
        if (m.line !== undefined) {
          heard = Date.now()
          if (!polled) push(m.line)
        }
        if (m.capacity) emit('capacity', m.capacity)
        if (m.done) done = m
      },
      props.code,
    )
  } catch (e) {
    // A refused request (wrong code, helper missing) is final; a cut stream is not.
    if (e instanceof ApiError && e.status > 0) {
      clearInterval(poll)
      return end(false, errorMessage(e))
    }
  }
  clearInterval(poll)
  if (!done) return recover()
  if (polled) {
    try {
      const last = await readLast()
      if (last?.lines) showLines(last.lines)
    } catch {
      // keep what is on screen
    }
  }
  end(Boolean(done.ok), done.error)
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
    <div v-if="state !== 'idle' || past.length" class="flex flex-col gap-1">
      <span class="text-xs text-muted-foreground">{{ t('setup.run.log') }}</span>
      <div
        ref="box"
        class="max-h-96 min-h-40 overflow-auto rounded-lg border border-zinc-800 bg-zinc-950 p-3 font-mono text-xs leading-relaxed text-zinc-300"
        aria-live="off"
      >
        <template v-for="(p, i) in past" :key="i">
          <div v-for="(l, j) in p.lines" :key="j" :class="lineCls(l)" class="whitespace-pre-wrap">{{ l }}</div>
          <div class="my-2 border-t border-zinc-700 pt-2 text-zinc-500">{{ t('setup.run.again', { n: i + 2 }) }}</div>
        </template>
        <div v-for="(l, j) in lines" :key="`c${j}`" :class="lineCls(l)" class="whitespace-pre-wrap">{{ l }}</div>
        <div v-if="state === 'running' || state === 'waiting'" class="text-zinc-500">
          <span class="inline-block animate-pulse motion-reduce:animate-none">_</span>
          {{ lines.length ? '' : t('setup.run.starting') }}
        </div>
      </div>
    </div>
  </div>
</template>
