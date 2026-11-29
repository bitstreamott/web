<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { useAuthStore } from '@/stores/auth'
import { inputCls } from './words'

/** Password again, plus a 2FA code when 2FA is on. Used before installs and trust changes. */
defineProps<{ idPrefix: string; passwordError?: string; codeError?: string }>()
const password = defineModel<string>('password', { required: true })
const code = defineModel<string>('code', { required: true })
const { t } = useI18n()
const auth = useAuthStore()
const needsCode = computed(() => auth.user?.totp_enabled ?? false)
</script>

<template>
  <div class="flex flex-col gap-1.5">
    <label :for="`${idPrefix}-pass`" class="text-sm font-medium">{{ t('modules.reauth.password') }}</label>
    <input
      :id="`${idPrefix}-pass`"
      v-model="password"
      type="password"
      autocomplete="current-password"
      :aria-invalid="Boolean(passwordError) || undefined"
      :aria-describedby="`${idPrefix}-pass-error`"
      :class="inputCls"
    />
    <p :id="`${idPrefix}-pass-error`" class="text-[13px] font-medium text-destructive" aria-live="assertive">{{ passwordError }}</p>
  </div>
  <div v-if="needsCode" class="flex flex-col gap-1.5">
    <label :for="`${idPrefix}-code`" class="text-sm font-medium">{{ t('modules.reauth.code') }}</label>
    <input
      :id="`${idPrefix}-code`"
      v-model="code"
      autocomplete="one-time-code"
      autocapitalize="off"
      spellcheck="false"
      :aria-invalid="Boolean(codeError) || undefined"
      :aria-describedby="`${idPrefix}-code-error`"
      :class="[inputCls, 'font-mono']"
    />
    <p :id="`${idPrefix}-code-error`" class="text-[13px] font-medium text-destructive" aria-live="assertive">{{ codeError }}</p>
  </div>
</template>
