<script setup lang="ts">
import { ArrowDown, ArrowUp, CircleCheck, CircleDot, MessageSquareReply, Minus } from '@lucide/vue'
import { useI18n } from 'vue-i18n'
import type { Ticket } from '@/api/types'

/** Ticket status or priority pill: icon and word, never color alone. */
defineProps<{ status?: Ticket['status']; priority?: Ticket['priority'] }>()
const { t } = useI18n()

const statusStyle = {
  open: { icon: CircleDot, cls: 'bg-info/12 text-info ring-info/25' },
  answered: { icon: MessageSquareReply, cls: 'bg-success/12 text-success ring-success/25' },
  closed: { icon: CircleCheck, cls: 'bg-muted text-muted-foreground ring-border' },
} as const
const priorityStyle = {
  high: { icon: ArrowUp, cls: 'text-destructive' },
  normal: { icon: Minus, cls: 'text-muted-foreground' },
  low: { icon: ArrowDown, cls: 'text-muted-foreground' },
} as const
</script>

<template>
  <span
    v-if="status"
    :class="['inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium whitespace-nowrap ring-1 ring-inset', statusStyle[status].cls]"
  >
    <component :is="statusStyle[status].icon" class="size-3.5" aria-hidden="true" />
    {{ t(`ops.tickets.statuses.${status}`) }}
  </span>
  <span v-else-if="priority" class="inline-flex items-center gap-1 text-sm whitespace-nowrap">
    <component :is="priorityStyle[priority].icon" :class="['size-3.5', priorityStyle[priority].cls]" aria-hidden="true" />
    {{ t(`ops.tickets.priorities.${priority}`) }}
  </span>
</template>
