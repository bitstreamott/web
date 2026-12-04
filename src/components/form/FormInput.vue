<script setup lang="ts">
import { Eye, EyeOff } from '@lucide/vue'
import { ref, type InputTypeHTMLAttribute } from 'vue'
import { useI18n } from 'vue-i18n'
import FormField from './FormField.vue'

/**
 * Text input bound to a form field. Set autocomplete and inputmode for phones.
 * type="password" gets a show/hide button and never blocks paste (WCAG 3.3.8).
 */
const props = defineProps<{
  name: string
  label: string
  description?: string
  type?: InputTypeHTMLAttribute
  placeholder?: string
  autocomplete?: string
  inputmode?: 'text' | 'numeric' | 'tel' | 'email' | 'url' | 'decimal' | 'search'
  /** Usernames, hosts, tokens: no autocapitalize or spellcheck. */
  plain?: boolean
  autofocus?: boolean
  /** Tab skips the show/hide button (forms where Tab should go straight to the next field). */
  revealUntabbable?: boolean
}>()
const { t } = useI18n()
const reveal = ref(false)
const inputCls =
  'h-11 w-full min-w-0 rounded-lg border border-input bg-card px-3 text-base text-foreground outline-none transition-colors placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 aria-invalid:border-destructive aria-invalid:ring-destructive/20 md:h-9 md:text-sm dark:bg-input/30'
</script>

<template>
  <FormField v-slot="{ id, value, invalid, describedBy, onChange, onBlur }" :name="name" :label="label" :description="description">
    <div class="relative">
      <input
        :id="id"
        :value="value ?? ''"
        :type="props.type === 'password' && reveal ? 'text' : (props.type ?? 'text')"
        :placeholder="placeholder"
        :autocomplete="autocomplete"
        :inputmode="inputmode"
        :autocapitalize="plain || props.type === 'password' ? 'off' : undefined"
        :spellcheck="plain || props.type === 'password' ? false : undefined"
        :autofocus="autofocus"
        :aria-invalid="invalid || undefined"
        :aria-describedby="describedBy"
        :class="[inputCls, props.type === 'password' && 'pr-11']"
        @input="onChange(($event.target as HTMLInputElement).value)"
        @blur="onBlur"
      />
      <button
        v-if="props.type === 'password'"
        type="button"
        class="absolute inset-y-0 right-0 grid w-11 place-items-center rounded-r-lg text-muted-foreground hover:text-foreground"
        :aria-label="reveal ? t('common.hidePassword') : t('common.showPassword')"
        :aria-pressed="reveal"
        :tabindex="revealUntabbable ? -1 : undefined"
        @click="reveal = !reveal"
      >
        <EyeOff v-if="reveal" class="size-4" /><Eye v-else class="size-4" />
      </button>
    </div>
  </FormField>
</template>
