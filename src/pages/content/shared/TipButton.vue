<script setup lang="ts">
import { Button } from '@/components/ui/button'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'

/**
 * Icon button whose name shows in a tooltip on hover and focus, and is its aria-label.
 * pressed makes it a toggle (aria-pressed). Other attributes (disabled, class, onClick) go to the button.
 */
defineOptions({ inheritAttrs: false })
defineProps<{ label: string; tip?: string; pressed?: boolean }>()
</script>

<template>
  <Tooltip>
    <TooltipTrigger as-child>
      <Button variant="outline" size="icon" v-bind="$attrs" :aria-label="label" :aria-pressed="pressed">
        <slot />
      </Button>
    </TooltipTrigger>
    <TooltipContent>{{ tip ?? label }}</TooltipContent>
  </Tooltip>
</template>
