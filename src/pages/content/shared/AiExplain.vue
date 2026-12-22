<script setup lang="ts">
import { Sparkles } from '@lucide/vue'
import { useMutation } from '@tanstack/vue-query'
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { RouterLink } from 'vue-router'
import { aiApi } from '@/api/content'
import { ApiError } from '@/api/client'
import { errorMessage } from '@/api/errors'
import type { AiExplainRequest } from '@/api/types'
import ResponsiveDialog from '@/components/common/ResponsiveDialog.vue'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { renderMarkdown } from './markdown'
import TipButton from './TipButton.vue'

/**
 * "Explain with AI" for one stream, or for the subject given. POST /ai/explain, answer rendered as safe markdown.
 * label turns the icon into a button with text. Give it a :key when the subject can change.
 */
const props = defineProps<{ streamId?: number; name: string; subject?: AiExplainRequest; title?: string; description?: string; label?: string }>()
const { t } = useI18n()
const open = ref(false)
const question = ref('')

const ask = useMutation({
  mutationFn: () =>
    aiApi.explain({ ...(props.subject ?? { subject_type: 'stream', subject_id: String(props.streamId) }), question: question.value.trim() || null }),
  meta: { silent: true },
})
const notConfigured = computed(() => ask.error.value instanceof ApiError && ask.error.value.code === 'ai_not_configured')
const html = computed(() => (ask.data.value ? renderMarkdown(ask.data.value.markdown) : ''))

function start() {
  open.value = true
  if (!ask.data.value && !ask.isPending.value) ask.mutate()
}
</script>

<template>
  <Button v-if="label" variant="outline" class="h-10 md:h-8" @click="start"><Sparkles /> {{ label }}</Button>
  <TipButton v-else :label="t('content.ai.explain')" @click="start"><Sparkles /></TipButton>
  <ResponsiveDialog v-model:open="open" :title="title ?? t('content.ai.title', { name })" :description="description ?? t('content.ai.description')" class="sm:max-w-2xl">
    <div class="max-h-[60dvh] min-h-24 overflow-y-auto" aria-live="polite" :aria-busy="ask.isPending.value">
      <div v-if="ask.isPending.value" class="space-y-2 py-2">
        <p class="text-sm text-muted-foreground">{{ t('content.ai.thinking') }}</p>
        <Skeleton class="h-4 w-full" /><Skeleton class="h-4 w-5/6" /><Skeleton class="h-4 w-2/3" />
      </div>
      <div v-else-if="notConfigured" class="space-y-2 rounded-lg border border-dashed p-4 text-sm">
        <p>{{ t('content.ai.notConfigured') }}</p>
        <RouterLink to="/settings/ai" class="font-medium text-primary underline-offset-4 hover:underline">{{ t('content.ai.configure') }}</RouterLink>
      </div>
      <p v-else-if="ask.error.value" class="text-sm text-destructive">{{ errorMessage(ask.error.value) }}</p>
      <template v-else-if="ask.data.value">
        <!-- Safe: renderMarkdown escapes all input and only emits its own tags. -->
        <!-- eslint-disable-next-line vue/no-v-html -->
        <div class="bs-markdown text-sm leading-relaxed" v-html="html" />
        <p class="mt-3 text-xs text-muted-foreground">
          {{ t('content.ai.via', { provider: ask.data.value.provider, model: ask.data.value.model }) }}
          <template v-if="ask.data.value.redacted.length"> {{ t('content.ai.redacted', { list: ask.data.value.redacted.join(', ') }) }}</template>
        </p>
      </template>
    </div>
    <form class="mt-3 flex gap-2" @submit.prevent="ask.mutate()">
      <label for="ai-question" class="sr-only">{{ t('content.ai.question') }}</label>
      <input
        id="ai-question"
        v-model="question"
        :placeholder="t('content.ai.questionPlaceholder')"
        class="h-10 min-w-0 flex-1 rounded-lg border border-input bg-card px-3 text-base outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 md:h-9 md:text-sm dark:bg-input/30"
      />
      <Button type="submit" :disabled="ask.isPending.value || notConfigured">{{ t('content.ai.ask') }}</Button>
    </form>
  </ResponsiveDialog>
</template>

<style>
.bs-markdown h4 { font-weight: 600; margin: 0.9em 0 0.3em; }
.bs-markdown p { margin: 0.5em 0; }
.bs-markdown ul { list-style: disc; padding-left: 1.25rem; margin: 0.5em 0; }
.bs-markdown ol { list-style: decimal; padding-left: 1.25rem; margin: 0.5em 0; }
.bs-markdown code { font-family: var(--font-mono, monospace); font-size: 0.85em; background: var(--muted); padding: 0.1em 0.3em; border-radius: 0.25rem; }
.bs-markdown pre { background: var(--muted); padding: 0.75rem; border-radius: 0.5rem; overflow-x: auto; margin: 0.5em 0; }
.bs-markdown pre code { background: none; padding: 0; }
</style>
