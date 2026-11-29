<script setup lang="ts">
import { Copy, Save, Sparkles, Square } from '@lucide/vue'
import { useClipboard } from '@vueuse/core'
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { RouterLink } from 'vue-router'
import { toast } from 'vue-sonner'
import { ApiError, type ListParams } from '@/api/client'
import { errorMessage } from '@/api/errors'
import { logsApi, type AiDone } from '@/api/logs'
import ResponsiveDialog from '@/components/common/ResponsiveDialog.vue'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { Switch } from '@/components/ui/switch'
import { renderMarkdown } from '@/pages/content/shared/markdown'

/**
 * "Analyze with AI" for a Logs view or a detection, plus plain questions.
 * The answer streams in. The server sends only a redacted summary or tool results.
 */
const props = defineProps<{
  view: string
  title: string
  query?: ListParams
  detection?: { kind: 'restream' | 'vod_theft'; line_id: number }
  size?: 'sm' | 'default'
}>()
const { t, locale } = useI18n()
const open = ref(false)
const includeIps = ref(false)
const question = ref('')
const text = ref('')
const used = ref<string[]>([])
const tools = ref<string[]>([])
const done = ref<AiDone | null>(null)
const error = ref<{ code: string; message: string } | null>(null)
const running = ref(false)
let abort: AbortController | null = null
const { copy } = useClipboard()

/** Pseudonyms (line-xxxx) become the real username once the server sends the map. */
const answer = computed(() => {
  let s = text.value
  for (const [code, l] of Object.entries(done.value?.pseudonyms ?? {})) s = s.split(code).join(`${l.username}`)
  return s
})
const html = computed(() => renderMarkdown(answer.value))

async function run(mode: 'analyze' | 'ask') {
  abort?.abort()
  abort = new AbortController()
  text.value = ''
  used.value = []
  tools.value = []
  done.value = null
  error.value = null
  running.value = true
  const body = { view: props.view, include_ips: includeIps.value, lang: locale.value as 'en' | 'pt-BR' | 'es', detection: props.detection }
  const h = {
    used: (d: { items: string[] }) => (used.value = d.items),
    tool: (d: { name: string }) => tools.value.push(d.name),
    text: (s: string) => (text.value += s),
    done: (d: AiDone) => (done.value = d),
    error: (d: { code: string; message: string }) => (error.value = d),
  }
  try {
    if (mode === 'ask') await logsApi.ask({ ...body, question: question.value.trim() }, h, abort.signal)
    else await logsApi.analyze(body, props.query ?? {}, h, abort.signal)
  } catch (e) {
    if (!(e instanceof DOMException && e.name === 'AbortError'))
      error.value = { code: e instanceof ApiError ? e.code : 'error', message: errorMessage(e) }
  } finally {
    running.value = false
  }
}

function start() {
  open.value = true
  if (!text.value && !running.value) void run('analyze')
}
function stop() {
  abort?.abort()
}
const notConfigured = computed(() => error.value?.code === 'ai_not_configured')

async function save() {
  try {
    await logsApi.createNote({ view: props.view, title: props.title, body: answer.value })
    toast.success(t('logs.ai.saved'))
  } catch (e) {
    toast.error(errorMessage(e))
  }
}
async function copyAnswer() {
  await copy(answer.value)
  toast.success(t('logs.ai.copied'))
}
</script>

<template>
  <Button variant="outline" :size="size ?? 'default'" @click="start"><Sparkles /> {{ t('logs.ai.analyze') }}</Button>
  <ResponsiveDialog v-model:open="open" :title="t('logs.ai.title', { name: title })" :description="t('logs.ai.description')" class="sm:max-w-2xl">
    <div class="max-h-[60dvh] min-h-24 space-y-3 overflow-y-auto" aria-live="polite" :aria-busy="running">
      <div v-if="notConfigured" class="space-y-2 rounded-lg border border-dashed p-4 text-sm">
        <p>{{ t('logs.ai.notConfigured') }}</p>
        <RouterLink to="/settings/ai" class="font-medium text-primary underline-offset-4 hover:underline">{{ t('logs.ai.configure') }}</RouterLink>
      </div>
      <p v-else-if="error" class="text-sm text-destructive">{{ error.message }}</p>
      <div v-if="running && !text" class="space-y-2 py-2">
        <p class="text-sm text-muted-foreground">{{ tools.length ? t('logs.ai.lookingUp', { n: tools.length }) : t('logs.ai.thinking') }}</p>
        <Skeleton class="h-4 w-full" /><Skeleton class="h-4 w-5/6" /><Skeleton class="h-4 w-2/3" />
      </div>
      <!-- Safe: renderMarkdown escapes all input and only emits its own tags. -->
      <!-- eslint-disable-next-line vue/no-v-html -->
      <div v-if="text" class="bs-markdown text-sm leading-relaxed" v-html="html" />
      <details v-if="used.length || tools.length" class="rounded-lg border p-3 text-xs text-muted-foreground">
        <summary class="cursor-pointer font-medium text-foreground">{{ t('logs.ai.dataUsed') }}</summary>
        <ul class="mt-2 list-disc space-y-0.5 pl-4">
          <li v-for="u in used" :key="u">{{ u }}</li>
          <li v-for="(n, i) in tools" :key="`${n}-${i}`">{{ t('logs.ai.tool', { name: n }) }}</li>
        </ul>
        <p class="mt-2">{{ includeIps ? t('logs.ai.ipsIncluded') : t('logs.ai.ipsCut') }}</p>
      </details>
      <template v-if="done">
        <p class="text-xs text-muted-foreground">
          {{ t('logs.ai.via', { provider: done.provider, model: done.model, tokens: done.tokens_in + done.tokens_out }) }}
        </p>
        <p class="rounded-lg bg-muted p-3 text-xs">{{ t('logs.ai.mayBeWrong') }}</p>
        <div class="flex flex-wrap gap-2">
          <Button size="sm" variant="outline" @click="copyAnswer"><Copy /> {{ t('logs.ai.copy') }}</Button>
          <Button size="sm" variant="outline" @click="save"><Save /> {{ t('logs.ai.save') }}</Button>
        </div>
      </template>
    </div>
    <div class="mt-3 space-y-2">
      <label class="flex items-center gap-2 text-sm text-muted-foreground"><Switch v-model="includeIps" /> {{ t('logs.ai.includeIps') }}</label>
      <form class="flex gap-2" @submit.prevent="run(question.trim() ? 'ask' : 'analyze')">
        <label for="logs-ai-question" class="sr-only">{{ t('logs.ai.question') }}</label>
        <input
          id="logs-ai-question"
          v-model="question"
          maxlength="1000"
          :placeholder="t('logs.ai.questionPlaceholder')"
          class="h-10 min-w-0 flex-1 rounded-lg border border-input bg-card px-3 text-base outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 md:h-9 md:text-sm dark:bg-input/30"
        />
        <Button v-if="running" type="button" variant="outline" @click="stop"><Square /> {{ t('logs.ai.stop') }}</Button>
        <Button v-else type="submit" :disabled="notConfigured">{{ question.trim() ? t('logs.ai.ask') : t('logs.ai.again') }}</Button>
      </form>
    </div>
  </ResponsiveDialog>
</template>
