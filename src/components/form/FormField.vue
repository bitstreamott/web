<script setup lang="ts">
import { useField } from 'vee-validate'
import { computed, useId } from 'vue'
import { useI18n } from 'vue-i18n'

/**
 * Label + control + hint + error, wired to vee-validate by `name`.
 * Labels are always visible, errors sit under the field and are linked with aria-describedby.
 * Error messages from zod are i18n keys; they are translated here.
 */
const props = defineProps<{ name: string; label: string; description?: string; horizontal?: boolean }>()
const { t, te } = useI18n()
const id = useId()
const { value, errorMessage, handleBlur, handleChange } = useField<unknown>(() => props.name)

const error = computed(() => {
  const msg = errorMessage.value
  if (!msg) return ''
  const [key, raw] = msg.split('|')
  // Raw zod messages are English. Show a generic hint instead; give the schema a key to be specific.
  if (!key || !te(key)) return t('validation.invalid')
  const params = raw ? (JSON.parse(raw) as Record<string, unknown>) : {}
  // A numeric count also picks the plural form ("1 crédito").
  return typeof params.count === 'number' ? t(key, params, params.count) : t(key, params)
})
const describedBy = computed(
  () => [props.description && !(error.value && !props.horizontal) && `${id}-hint`, error.value && `${id}-error`].filter(Boolean).join(' ') || undefined,
)
</script>

<template>
  <div :class="horizontal ? 'flex items-start justify-between gap-4' : 'flex flex-col gap-1.5'">
    <div :class="horizontal ? 'flex flex-col gap-1' : 'contents'">
      <label :for="id" class="text-sm font-medium text-foreground">{{ label }}</label>
      <p v-if="description && horizontal" :id="`${id}-hint`" class="text-[13px] text-muted-foreground">
        {{ description }}
      </p>
    </div>
    <slot
      :id="id"
      :value="value"
      :invalid="Boolean(error)"
      :described-by="describedBy"
      :on-change="handleChange"
      :on-blur="handleBlur"
    />
    <!-- The error replaces the hint, so the same rule is never said twice. -->
    <p v-if="description && !horizontal && !error" :id="`${id}-hint`" class="text-[13px] text-muted-foreground">
      {{ description }}
    </p>
    <p v-if="error" :id="`${id}-error`" class="text-[13px] font-medium text-destructive">{{ error }}</p>
  </div>
</template>
