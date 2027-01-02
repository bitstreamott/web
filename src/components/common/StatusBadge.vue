<script setup lang="ts">
import { Ban, CircleCheck, CircleDashed, CircleOff, CirclePause, CircleX, Clock, LoaderCircle, TriangleAlert } from '@lucide/vue'
import { computed, type Component } from 'vue'
import { useI18n } from 'vue-i18n'

/**
 * One dictionary of status words for the whole app.
 * Status is never shown by color alone: every pill has an icon and a word.
 */
export type Status =
  | 'online'
  /** Playing, but from a backup source (amber, not green). */
  | 'backup'
  | 'offline'
  | 'offline_video'
  | 'starting'
  | 'error'
  | 'disabled'
  | 'idle'
  | 'active'
  | 'trial'
  | 'expired'
  | 'blocked'

const props = defineProps<{
  status: Status
  /** Short reason, shown as a subline and to screen readers ("Source 2 timed out"). */
  reason?: string
  size?: 'sm' | 'md'
  /** Visible text instead of the status word (e.g. an uptime). The word stays for screen readers. */
  label?: string
  /** No reason subline (one line, stable height); the reason stays for screen readers. */
  compact?: boolean
  /** Only the colored icon; the word goes to the tooltip and screen readers. */
  iconOnly?: boolean
}>()

const { t } = useI18n()

const styles: Record<Status, { icon: Component; cls: string; spin?: boolean }> = {
  online: { icon: CircleCheck, cls: 'bg-success/12 text-success ring-success/25' },
  backup: { icon: TriangleAlert, cls: 'bg-warning/15 text-warning-foreground ring-warning/30 dark:text-warning' },
  offline_video: { icon: TriangleAlert, cls: 'bg-warning/15 text-warning-foreground ring-warning/30 dark:text-warning' },
  active: { icon: CircleCheck, cls: 'bg-success/12 text-success ring-success/25' },
  starting: { icon: LoaderCircle, cls: 'bg-info/12 text-info ring-info/25', spin: true },
  trial: { icon: Clock, cls: 'bg-info/12 text-info ring-info/25' },
  idle: { icon: CirclePause, cls: 'bg-muted text-muted-foreground ring-border' },
  offline: { icon: CircleX, cls: 'bg-destructive/10 text-destructive ring-destructive/25' },
  error: { icon: TriangleAlert, cls: 'bg-destructive/10 text-destructive ring-destructive/25' },
  expired: { icon: CircleDashed, cls: 'bg-warning/15 text-warning-foreground ring-warning/30 dark:text-warning' },
  blocked: { icon: Ban, cls: 'bg-destructive/10 text-destructive ring-destructive/25' },
  disabled: { icon: CircleOff, cls: 'bg-muted text-muted-foreground ring-border' },
}

const s = computed(() => styles[props.status])
</script>

<template>
  <span v-if="iconOnly" :class="['inline-flex', s.cls.split(' ').find((c) => c.startsWith('text-'))]" :title="t(`status.${status}`)">
    <component :is="s.icon" :class="['size-4.5', s.spin && 'animate-spin']" aria-hidden="true" />
    <span class="sr-only">{{ t(`status.${status}`) }}</span>
  </span>
  <span v-else class="inline-flex flex-col items-start gap-0.5">
    <span
      :class="[
        'inline-flex items-center gap-1 rounded-full font-medium ring-1 ring-inset whitespace-nowrap',
        size === 'sm' ? 'px-1.5 py-px text-[11px]' : 'px-2 py-0.5 text-xs',
        s.cls,
      ]"
    >
      <component :is="s.icon" :class="['size-3.5 shrink-0', s.spin && 'animate-spin']" aria-hidden="true" />
      <template v-if="label">
        <span class="tabular" aria-hidden="true">{{ label }}</span>
        <span class="sr-only">{{ t(`status.${status}`) }}, {{ label }}</span>
      </template>
      <template v-else>{{ t(`status.${status}`) }}</template>
      <span v-if="reason" class="sr-only">: {{ reason }}</span>
    </span>
    <span v-if="reason && !compact" class="max-w-56 truncate text-xs text-muted-foreground" aria-hidden="true">{{ reason }}</span>
  </span>
</template>
