<script setup lang="ts">
import { Download, ShieldCheck, ShieldOff } from '@lucide/vue'
import { useMutation } from '@tanstack/vue-query'
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { toast } from 'vue-sonner'
import { ApiError } from '@/api/client'
import { errorMessage } from '@/api/errors'
import { accountApi } from '@/api/ops'
import type { TotpEnrollment } from '@/api/types'
import CopyField from '@/components/common/CopyField.vue'
import QrCode from '@/components/common/QrCode.vue'
import ResponsiveDialog from '@/components/common/ResponsiveDialog.vue'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { copyText } from '@/lib/ops'
import { useAuthStore } from '@/stores/auth'

const { t } = useI18n()
const auth = useAuthStore()
const enabled = computed(() => auth.user?.totp_enabled ?? false)

/** Which dialog is open. */
const step = ref<'enroll' | 'codes' | 'disable' | 'regen' | null>(null)
const open = computed({ get: () => step.value !== null, set: (v) => !v && close() })
const enrollment = ref<TotpEnrollment | null>(null)
const codes = ref<string[]>([])
const code = ref('')
const password = ref('')
const error = ref('')

const emit = defineEmits<{ done: [] }>()

function close() {
  // Closing the recovery codes after turning 2FA on ends the enrollment.
  if (step.value === 'codes' && enabled.value) emit('done')
  step.value = null
  code.value = ''
  password.value = ''
  error.value = ''
  codes.value = []
  enrollment.value = null
}
const fail = (e: unknown) => {
  error.value = e instanceof ApiError && (e.status === 400 || e.status === 401) ? t('errors.invalid_totp') : errorMessage(e)
}

const enroll = useMutation({
  mutationFn: accountApi.enroll2fa,
  onSuccess: (e) => {
    enrollment.value = e
    step.value = 'enroll'
  },
})
const verify = useMutation({
  mutationFn: () => accountApi.verify2fa(code.value.trim()),
  meta: { silent: true },
  onSuccess: (r) => {
    if (auth.user) auth.user = { ...auth.user, totp_enabled: true }
    codes.value = r.recovery_codes
    code.value = ''
    error.value = ''
    step.value = 'codes'
    toast.success(t('ops.profile.twofa.enabled'))
  },
  onError: fail,
})
const disable = useMutation({
  mutationFn: () => accountApi.disable2fa(password.value, code.value.trim()),
  meta: { silent: true },
  onSuccess: () => {
    if (auth.user) auth.user = { ...auth.user, totp_enabled: false }
    close()
    toast.success(t('ops.profile.twofa.disabled'))
  },
  onError: fail,
})
const regen = useMutation({
  mutationFn: () => accountApi.newRecoveryCodes(code.value.trim()),
  meta: { silent: true },
  onSuccess: (r) => {
    codes.value = r.recovery_codes
    code.value = ''
    error.value = ''
    step.value = 'codes'
  },
  onError: fail,
})

const copied = ref(false)
async function copyCodes() {
  await copyText(codes.value.join('\n'))
  copied.value = true
  setTimeout(() => (copied.value = false), 2000)
}
function downloadCodes() {
  const text = `${t('ops.profile.twofa.fileHeader', { user: auth.user?.username ?? '' })}\n\n${codes.value.join('\n')}\n`
  const url = URL.createObjectURL(new Blob([text], { type: 'text/plain' }))
  Object.assign(document.createElement('a'), { href: url, download: 'bitstream-recovery-codes.txt' }).click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

const codeOk = computed(() => /^\d{6}$/.test(code.value.trim()) || (step.value === 'disable' && code.value.trim().length >= 8))
const title = computed(() => (step.value ? t(`ops.profile.twofa.steps.${step.value}`) : ''))
const codeInput =
  'h-12 w-full rounded-lg border border-input bg-card px-3 text-center font-mono text-xl tracking-[0.3em] outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 aria-invalid:border-destructive dark:bg-input/30'
</script>

<template>
  <Card>
    <CardHeader>
      <CardTitle class="flex items-center gap-2">
        <ShieldCheck v-if="enabled" class="size-4 text-success" aria-hidden="true" /><ShieldOff v-else class="size-4 text-muted-foreground" aria-hidden="true" />
        {{ t('ops.profile.twofa.title') }}
      </CardTitle>
      <CardDescription>{{ enabled ? t('ops.profile.twofa.onBody') : t('ops.profile.twofa.offBody') }}</CardDescription>
    </CardHeader>
    <CardContent class="flex flex-wrap gap-2">
      <Button v-if="!enabled" class="h-10 sm:h-8" :disabled="enroll.isPending.value" @click="enroll.mutate()">{{ t('ops.profile.twofa.turnOn') }}</Button>
      <template v-else>
        <Button variant="outline" class="h-10 sm:h-8" @click="step = 'regen'">{{ t('ops.profile.twofa.newCodes') }}</Button>
        <Button variant="destructive" class="h-10 sm:h-8" @click="step = 'disable'">{{ t('ops.profile.twofa.turnOff') }}</Button>
      </template>
    </CardContent>
  </Card>

  <ResponsiveDialog v-model:open="open" :role="step === 'codes' ? 'alertdialog' : 'dialog'" :title="title" :description="step ? t(`ops.profile.twofa.stepBody.${step}`) : ''">
    <!-- Scan and confirm -->
    <form v-if="step === 'enroll' && enrollment" id="twofa-form" class="flex flex-col items-center gap-4 pb-2" @submit.prevent="codeOk && verify.mutate()">
      <QrCode :value="enrollment.otpauth_url" :label="t('ops.profile.twofa.qrLabel')" />
      <CopyField class="w-full" :label="t('ops.profile.twofa.secret')" :value="enrollment.secret" mono />
      <div class="flex w-full flex-col gap-1.5">
        <label for="twofa-code" class="text-sm font-medium">{{ t('ops.profile.twofa.code') }}</label>
        <input id="twofa-code" v-model="code" inputmode="numeric" autocomplete="one-time-code" maxlength="6" :aria-invalid="Boolean(error) || undefined" aria-describedby="twofa-error" :class="codeInput" />
        <p id="twofa-error" class="text-[13px] font-medium text-destructive" aria-live="assertive">{{ error }}</p>
      </div>
    </form>

    <!-- Recovery codes, shown once -->
    <div v-else-if="step === 'codes'" class="flex flex-col gap-3 pb-2">
      <ol class="grid grid-cols-2 gap-2 rounded-lg border bg-muted/40 p-3 font-mono text-sm">
        <li v-for="c in codes" :key="c">{{ c }}</li>
      </ol>
      <p class="rounded-lg bg-warning/15 px-3 py-2 text-[13px]">{{ t('ops.profile.twofa.codesWarn') }}</p>
      <div class="flex gap-2">
        <Button variant="outline" class="h-10 flex-1" @click="copyCodes">{{ copied ? t('common.copied') : t('ops.common.copyAll') }}</Button>
        <Button variant="outline" class="h-10 flex-1" @click="downloadCodes"><Download /> {{ t('ops.profile.twofa.download') }}</Button>
      </div>
      <span class="sr-only" aria-live="polite">{{ copied ? t('toast.copied') : '' }}</span>
    </div>

    <!-- Turn off or new codes -->
    <form v-else-if="step === 'disable' || step === 'regen'" id="twofa-form" class="flex flex-col gap-4 pb-2" @submit.prevent="codeOk && (step === 'disable' ? disable.mutate() : regen.mutate())">
      <div v-if="step === 'disable'" class="flex flex-col gap-1.5">
        <label for="twofa-pass" class="text-sm font-medium">{{ t('ops.profile.password.current') }}</label>
        <input id="twofa-pass" v-model="password" type="password" autocomplete="current-password" class="h-11 rounded-lg border border-input bg-card px-3 text-base outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 md:h-9 md:text-sm dark:bg-input/30" />
      </div>
      <div class="flex flex-col gap-1.5">
        <label for="twofa-code2" class="text-sm font-medium">{{ step === 'disable' ? t('ops.profile.twofa.codeOrRecovery') : t('ops.profile.twofa.code') }}</label>
        <input id="twofa-code2" v-model="code" :inputmode="step === 'disable' ? 'text' : 'numeric'" autocomplete="one-time-code" autocapitalize="off" spellcheck="false" :aria-invalid="Boolean(error) || undefined" aria-describedby="twofa-error2" :class="codeInput" />
        <p id="twofa-error2" class="text-[13px] font-medium text-destructive" aria-live="assertive">{{ error }}</p>
      </div>
    </form>

    <template #footer>
      <template v-if="step === 'codes'">
        <Button size="lg" @click="close">{{ t('ops.profile.twofa.saved') }}</Button>
      </template>
      <template v-else>
        <Button variant="outline" size="lg" @click="close">{{ t('common.cancel') }}</Button>
        <Button
          type="submit"
          form="twofa-form"
          size="lg"
          :class="step === 'disable' && 'bg-destructive text-white hover:bg-destructive/90'"
          :disabled="!codeOk || (step === 'disable' && !password) || verify.isPending.value || disable.isPending.value || regen.isPending.value"
        >
          {{ step === 'enroll' ? t('ops.profile.twofa.confirm') : step === 'disable' ? t('ops.profile.twofa.turnOff') : t('ops.profile.twofa.newCodes') }}
        </Button>
      </template>
    </template>
  </ResponsiveDialog>
</template>
