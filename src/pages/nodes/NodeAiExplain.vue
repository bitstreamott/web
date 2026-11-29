<script setup lang="ts">
import { Sparkles } from '@lucide/vue'
import { useMutation } from '@tanstack/vue-query'
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { RouterLink } from 'vue-router'
import { ApiError } from '@/api/client'
import { errorMessage } from '@/api/errors'
import { opsNodesApi } from '@/api/ops'
import Markdown from '@/components/common/Markdown.vue'
import ResponsiveDialog from '@/components/common/ResponsiveDialog.vue'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'

/** "Explain with AI" for a server. Says what is sent before sending it. */
const props = defineProps<{ nodeId: number; name: string; question?: string; label?: string; size?: 'sm' | 'default' }>()
const { t } = useI18n()
const open = ref(false)
const question = ref(props.question ?? '')

const ask = useMutation({
  mutationFn: () => opsNodesApi.explain({ subject_type: 'node', subject_id: String(props.nodeId), question: question.value.trim() || null }),
  meta: { silent: true },
})
const notConfigured = computed(() => {
  const e = ask.error.value
  return e instanceof ApiError && (e.code === 'ai_not_configured' || e.code === 'ai_disabled' || e.status === 404 || e.status === 409)
})
</script>

<template>
  <Button variant="outline" :size="size ?? 'default'" :class="size === 'sm' ? '' : 'h-10 md:h-8'" @click="open = true">
    <Sparkles /> {{ label ?? t('ops.nodes.ai.explain') }}
  </Button>
  <ResponsiveDialog v-model:open="open" :title="t('ops.nodes.ai.title', { name })" :description="t('ops.nodes.ai.sends')" class="sm:max-w-2xl">
    <div class="max-h-[60dvh] min-h-16 overflow-y-auto" aria-live="polite" :aria-busy="ask.isPending.value">
      <div v-if="ask.isPending.value" class="space-y-2 py-2">
        <p class="text-sm text-muted-foreground">{{ t('ops.nodes.ai.thinking') }}</p>
        <Skeleton class="h-4 w-full" /><Skeleton class="h-4 w-5/6" /><Skeleton class="h-4 w-2/3" />
      </div>
      <div v-else-if="notConfigured" class="space-y-2 rounded-lg border border-dashed p-4 text-sm">
        <p>{{ t('ops.nodes.ai.notConfigured') }}</p>
        <RouterLink to="/settings/ai" class="font-medium text-primary underline-offset-4 hover:underline">{{ t('ops.nodes.ai.configure') }}</RouterLink>
      </div>
      <p v-else-if="ask.error.value" class="text-sm text-destructive" role="alert">{{ errorMessage(ask.error.value) }}</p>
      <template v-else-if="ask.data.value">
        <Markdown :source="ask.data.value.markdown" class="text-sm" />
        <p class="mt-3 text-xs text-muted-foreground">
          {{ t('ops.nodes.ai.via', { provider: ask.data.value.provider, model: ask.data.value.model }) }}
          <template v-if="ask.data.value.redacted.length"> {{ t('ops.nodes.ai.redacted', { list: ask.data.value.redacted.join(', ') }) }}</template>
        </p>
      </template>
    </div>
    <form class="mt-3 flex flex-col gap-2 sm:flex-row" @submit.prevent="ask.mutate()">
      <label :for="`ai-q-${nodeId}`" class="sr-only">{{ t('ops.nodes.ai.question') }}</label>
      <input
        :id="`ai-q-${nodeId}`"
        v-model="question"
        :placeholder="t('ops.nodes.ai.questionPlaceholder')"
        class="h-11 min-w-0 flex-1 rounded-lg border border-input bg-card px-3 text-base outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 md:h-9 md:text-sm dark:bg-input/30"
      />
      <Button type="submit" class="h-11 md:h-9" :disabled="ask.isPending.value || notConfigured"><Sparkles /> {{ ask.data.value ? t('ops.nodes.ai.askAgain') : t('ops.nodes.ai.ask') }}</Button>
    </form>
  </ResponsiveDialog>
</template>
