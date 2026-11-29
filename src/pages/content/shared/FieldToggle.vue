<script setup lang="ts">
import { useField } from 'vee-validate'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import TipButton from './TipButton.vue'

/** Compact on/off icon button bound to a boolean form field. The tooltip says the name, the state and what it does. */
const props = defineProps<{ name: string; label: string; hint?: string; tone?: 'primary' | 'warning' }>()
const { t } = useI18n()
const { value, handleChange } = useField<boolean>(() => props.name)
const on = computed(() => Boolean(value.value))
const tip = computed(() => `${props.label}: ${on.value ? t('content.toggle.on') : t('content.toggle.off')}.${props.hint ? ` ${props.hint}` : ''}`)
</script>

<template>
  <TipButton
    :label="label"
    :tip="tip"
    :pressed="on"
    :class="
      on
        ? tone === 'warning'
          ? 'border-warning bg-warning/15 text-warning-foreground hover:bg-warning/25 dark:text-warning'
          : 'border-primary bg-primary text-primary-foreground hover:bg-primary/90 hover:text-primary-foreground'
        : 'text-muted-foreground'
    "
    @click="handleChange(!on)"
  >
    <slot :on="on" />
  </TipButton>
</template>
