<script setup lang="ts">
import { RefreshCw, TriangleAlert } from '@lucide/vue'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { ApiError } from '@/api/client'
import { errorMessage } from '@/api/errors'
import { Button } from '@/components/ui/button'

/**
 * Inline error for one widget or list, with a retry button. One broken query never blanks the page.
 * Use with `meta: { silent: true }` on the query so it does not also toast.
 */
const props = defineProps<{ error: unknown; compact?: boolean }>()
defineEmits<{ retry: [] }>()
const { t } = useI18n()
const text = computed(() =>
  props.error instanceof ApiError && (props.error.status === 404 || props.error.status === 501)
    ? t('ops.common.notReady')
    : errorMessage(props.error),
)
</script>

<template>
  <div
    role="alert"
    :class="['flex items-center gap-3 rounded-xl border border-dashed text-sm text-muted-foreground', compact ? 'px-3 py-2.5' : 'flex-col justify-center px-6 py-10 text-center']"
  >
    <TriangleAlert class="size-5 shrink-0 text-warning-foreground dark:text-warning" aria-hidden="true" />
    <p class="min-w-0 flex-1">{{ text }}</p>
    <Button variant="outline" size="sm" @click="$emit('retry')"><RefreshCw /> {{ t('ops.common.retry') }}</Button>
  </div>
</template>
