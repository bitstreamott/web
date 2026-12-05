<script setup lang="ts">
import { Check, Copy, Eye, EyeOff } from '@lucide/vue'
import { computed, ref, useId } from 'vue'
import { useI18n } from 'vue-i18n'
import { Button } from '@/components/ui/button'

/**
 * Read-only value with a copy button. Feedback is the button itself ("Copied" for 2s)
 * plus a polite live region, never only a toast.
 */
/** wrap: show long values (commands) in full on several lines instead of a scrolling input. */
/** noCopy: no copy button; a default slot puts other actions (Open) in its place. */
const props = defineProps<{ label: string; value: string; secret?: boolean; mono?: boolean; wrap?: boolean; noCopy?: boolean }>()
const { t } = useI18n()
const copied = ref(false)
const revealed = ref(false)
const id = useId()
let timer: ReturnType<typeof setTimeout> | undefined

const shown = computed(() => (props.secret && !revealed.value ? '•'.repeat(Math.min(props.value.length, 16)) : props.value))

async function copy() {
  try {
    await navigator.clipboard.writeText(props.value)
  } catch {
    // Plain http or old browser: fall back to a hidden textarea.
    const el = Object.assign(document.createElement('textarea'), { value: props.value })
    el.style.position = 'fixed'
    el.style.opacity = '0'
    document.body.append(el)
    el.select()
    document.execCommand('copy')
    el.remove()
  }
  copied.value = true
  clearTimeout(timer)
  timer = setTimeout(() => (copied.value = false), 2000)
}
</script>

<template>
  <div class="space-y-1.5">
    <label :for="id" class="text-xs font-medium text-muted-foreground">{{ label }}</label>
    <div class="flex items-stretch gap-1.5">
      <textarea
        v-if="wrap"
        :id="id"
        :value="shown"
        readonly
        rows="3"
        :class="[
          'min-w-0 flex-1 resize-none rounded-lg border bg-muted/40 px-3 py-2 text-sm break-all text-foreground outline-none focus-visible:ring-3 focus-visible:ring-ring/50',
          mono && 'font-mono text-[13px]',
        ]"
        @focus="($event.target as HTMLTextAreaElement).select()"
      />
      <input
        v-else
        :id="id"
        :value="shown"
        readonly
        :class="[
          'h-10 min-w-0 flex-1 rounded-lg border bg-muted/40 px-3 text-sm text-foreground outline-none focus-visible:ring-3 focus-visible:ring-ring/50',
          mono && 'font-mono text-[13px]',
        ]"
        @focus="($event.target as HTMLInputElement).select()"
      />
      <Button
        v-if="secret"
        variant="outline"
        size="icon-lg"
        class="size-10"
        :aria-label="revealed ? t('common.hide') : t('common.show')"
        :aria-pressed="revealed"
        @click="revealed = !revealed"
      >
        <EyeOff v-if="revealed" /><Eye v-else />
      </Button>
      <slot />
      <Button v-if="!noCopy" variant="outline" class="h-10 min-w-24" :aria-label="`${t('common.copy')}: ${label}`" @click="copy">
        <Check v-if="copied" class="text-success" /><Copy v-else />
        {{ copied ? t('common.copied') : t('common.copy') }}
      </Button>
    </div>
    <span class="sr-only" aria-live="polite">{{ copied ? t('toast.copied') : '' }}</span>
  </div>
</template>
