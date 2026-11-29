<script setup lang="ts">
import { TriangleAlert } from '@lucide/vue'
import { computed, reactive, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { ApiError } from '@/api/client'
import { errorMessage } from '@/api/errors'
import type { Reauth } from '@/api/tools'
import ResponsiveDialog from '@/components/common/ResponsiveDialog.vue'
import { Button } from '@/components/ui/button'
import { useAuthStore } from '@/stores/auth'

/**
 * The stronger confirm of the tools: type a word, and when `reauth` is on, the password again
 * plus a 2FA code (as backup restore does). The parent runs the action in `run` and may throw an
 * ApiError: password and code errors land under their fields.
 */
const props = defineProps<{
  title: string
  description?: string
  /** Word to type. Empty: no typed word. */
  word?: string
  reauth?: boolean
  confirmText: string
  /** Disables the button (for example while a preview loads). */
  blocked?: boolean
  run: (auth: Reauth) => Promise<unknown>
}>()
const open = defineModel<boolean>('open', { default: false })
const { t } = useI18n()
const auth = useAuthStore()
const needsCode = computed(() => props.reauth && (auth.user?.totp_enabled ?? false))
const typed = ref('')
const password = ref('')
const code = ref('')
const busy = ref(false)
const errors = reactive({ password: '', code: '', form: '' })
watch(open, (v) => {
  if (!v) return
  typed.value = password.value = code.value = ''
  errors.password = errors.code = errors.form = ''
})
const ready = computed(
  () =>
    !props.blocked &&
    !busy.value &&
    (!props.word || typed.value.trim().toUpperCase() === props.word.toUpperCase()) &&
    (!props.reauth || password.value !== '') &&
    (!needsCode.value || code.value.trim() !== ''),
)

async function submit() {
  if (!ready.value) return
  busy.value = true
  errors.password = errors.code = errors.form = ''
  try {
    await props.run({ password: password.value, totp_code: needsCode.value ? code.value.trim() : undefined })
  } catch (e) {
    const c = e instanceof ApiError ? e.code : ''
    if (c === 'invalid_password') errors.password = t('errors.invalid_password')
    else if (c === 'totp_invalid') errors.code = t('errors.totp_invalid')
    else if (c === 'rate_limited') errors.form = t('tools.common.rateLimited')
    else errors.form = errorMessage(e)
  } finally {
    busy.value = false
  }
}

const inputCls =
  'h-11 w-full rounded-lg border border-input bg-card px-3 text-base outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 aria-invalid:border-destructive md:h-9 md:text-sm dark:bg-input/30'
</script>

<template>
  <ResponsiveDialog v-model:open="open" role="alertdialog" :title="title" :description="description">
    <form id="tools-strong-confirm" class="flex flex-col gap-4" @submit.prevent="submit">
      <slot />
      <p v-if="word || reauth" class="flex gap-2 rounded-lg border border-warning/40 bg-warning/10 p-3 text-sm">
        <TriangleAlert class="mt-0.5 size-4 shrink-0 text-warning-foreground dark:text-warning" aria-hidden="true" />
        {{ t('tools.common.noUndo') }}
      </p>
      <div v-if="word" class="flex flex-col gap-1.5">
        <label for="tools-word" class="text-sm font-medium">{{ t('tools.common.typeWord', { word }) }}</label>
        <input id="tools-word" v-model="typed" autocomplete="off" spellcheck="false" :placeholder="word" :class="[inputCls, 'font-mono']" />
      </div>
      <div v-if="reauth" class="flex flex-col gap-1.5">
        <label for="tools-pass" class="text-sm font-medium">{{ t('tools.common.password') }}</label>
        <input
          id="tools-pass"
          v-model="password"
          type="password"
          autocomplete="current-password"
          :aria-invalid="Boolean(errors.password) || undefined"
          aria-describedby="tools-pass-error"
          :class="inputCls"
        />
        <p id="tools-pass-error" class="text-[13px] font-medium text-destructive" aria-live="assertive">{{ errors.password }}</p>
      </div>
      <div v-if="needsCode" class="flex flex-col gap-1.5">
        <label for="tools-code" class="text-sm font-medium">{{ t('ops.profile.twofa.codeOrRecovery') }}</label>
        <input
          id="tools-code"
          v-model="code"
          autocomplete="one-time-code"
          spellcheck="false"
          :aria-invalid="Boolean(errors.code) || undefined"
          aria-describedby="tools-code-error"
          :class="[inputCls, 'font-mono']"
        />
        <p id="tools-code-error" class="text-[13px] font-medium text-destructive" aria-live="assertive">{{ errors.code }}</p>
      </div>
      <p v-if="errors.form" role="alert" class="rounded-lg bg-destructive/10 px-3 py-2.5 text-sm text-destructive">{{ errors.form }}</p>
    </form>
    <template #footer>
      <Button variant="outline" size="lg" @click="open = false">{{ t('common.cancel') }}</Button>
      <Button type="submit" form="tools-strong-confirm" size="lg" class="bg-destructive text-white hover:bg-destructive/90" :disabled="!ready">
        {{ confirmText }}
      </Button>
    </template>
  </ResponsiveDialog>
</template>
