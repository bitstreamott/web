<script setup lang="ts">
import { ArrowLeft, Clock, LoaderCircle, ShieldCheck, TriangleAlert } from '@lucide/vue'
import { useForm } from 'vee-validate'
import { ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { RouterLink, useRoute, useRouter } from 'vue-router'
import { z } from 'zod'
import { ApiError } from '@/api/client'
import { errorMessage } from '@/api/errors'
import { splashOn } from '@/components/brand/BootSplash.vue'
import FormInput from '@/components/form/FormInput.vue'
import { Button } from '@/components/ui/button'
import { msg, zodForm } from '@/lib/zod-form'
import { DEMO, useAuthStore } from '@/stores/auth'

const { t } = useI18n()
const auth = useAuthStore()
const route = useRoute()
const router = useRouter()

/** True after the server answered `totp_required`. */
const needCode = ref(false)
const error = ref('')

// One form for both steps: vee-validate allows one useForm per component (fields bind to the last one).
const form = useForm({
  // The code step unmounts the username/password fields, but the second login call still needs them.
  keepValuesOnUnmount: true,
  initialValues: { username: '', password: '', code: '' },
  validationSchema: zodForm(
    z.object({ username: z.string(), password: z.string(), code: z.string() }).superRefine((v, ctx) => {
      const need = (path: string, ok: boolean, message = 'validation.required') => {
        if (!ok) ctx.addIssue({ code: 'custom', path: [path], message })
      }
      if (!needCode.value) {
        need('username', v.username.trim().length > 0)
        need('password', v.password.length > 0)
      } else {
        need('code', /^\d{6}$/.test(v.code.trim()), msg('validation.digits', { count: 6 }))
      }
    }),
  ),
})

/** A 401 here always means bad credentials or a bad code, whatever the server code says. */
function loginError(e: unknown) {
  if (e instanceof ApiError && e.status === 401) return t(needCode.value ? 'errors.invalid_totp' : 'errors.invalid_credentials')
  return errorMessage(e)
}

async function done() {
  const redirect = typeof route.query.redirect === 'string' && route.query.redirect.startsWith('/') ? route.query.redirect : '/'
  // Welcome splash while the panel opens. ponytail: fixed 1.2 s minimum so it never just flashes.
  splashOn.value = true
  try {
    await Promise.all([router.replace(redirect), new Promise((r) => setTimeout(r, 1200))])
  } finally {
    splashOn.value = false
  }
}

const signIn = form.handleSubmit(async (v) => {
  error.value = ''
  try {
    needCode.value = await auth.login(v.username, v.password)
    if (!needCode.value) await done()
  } catch (e) {
    error.value = loginError(e)
  }
})

const verify = form.handleSubmit(async (v) => {
  error.value = ''
  try {
    await auth.login(v.username, v.password, v.code.trim())
    await done()
  } catch (e) {
    error.value = loginError(e)
    form.setFieldValue('code', '')
  }
})

function backToPassword() {
  needCode.value = false
  error.value = ''
}
</script>

<template>
  <div class="w-full max-w-[380px]">
    <div>
      <div
        v-if="auth.expired && !needCode"
        class="mb-5 flex items-start gap-2.5 rounded-lg border border-warning/30 bg-warning/10 px-3 py-2.5 text-sm text-foreground"
        role="status"
      >
        <Clock class="mt-0.5 size-4 shrink-0 text-warning-foreground dark:text-warning" aria-hidden="true" />
        {{ t('auth.sessionExpired') }}
      </div>

      <template v-if="!needCode">
        <h1 class="text-2xl font-semibold tracking-[-0.025em]">{{ t('auth.login.title') }}</h1>
        <p class="mt-1.5 text-sm text-muted-foreground">{{ t('auth.login.subtitle') }}</p>

        <form class="mt-8 flex flex-col gap-4" novalidate @submit="signIn">
          <FormInput name="username" :label="t('auth.username')" autocomplete="username" plain autofocus />
          <FormInput name="password" type="password" :label="t('auth.password')" autocomplete="current-password" />
          <div class="-mt-1 flex justify-end">
            <RouterLink to="/forgot-password" class="rounded text-sm font-medium text-primary hover:underline">
              {{ t('auth.forgot.link') }}
            </RouterLink>
          </div>
          <p v-if="error" role="alert" class="flex items-start gap-2 rounded-lg bg-destructive/10 px-3 py-2.5 text-sm text-destructive">
            <TriangleAlert class="mt-0.5 size-4 shrink-0" aria-hidden="true" />{{ error }}
          </p>
          <Button type="submit" size="lg" class="h-11 w-full text-[15px] md:h-10" :disabled="form.isSubmitting.value">
            <LoaderCircle v-if="form.isSubmitting.value" class="animate-spin" aria-hidden="true" />
            {{ t('auth.login.submit') }}
          </Button>
        </form>
      </template>

      <template v-else>
        <div class="grid size-11 place-items-center rounded-full bg-accent text-accent-foreground">
          <ShieldCheck class="size-5" aria-hidden="true" />
        </div>
        <h1 class="mt-4 text-2xl font-semibold tracking-[-0.025em]">{{ t('auth.totp.title') }}</h1>
        <p class="mt-1 text-sm text-muted-foreground">{{ t('auth.totp.subtitle') }}</p>

        <form class="mt-6 flex flex-col gap-4" novalidate @submit="verify">
          <FormInput
            name="code"
            :label="t('auth.totp.code')"
            inputmode="numeric"
            autocomplete="one-time-code"
            placeholder="000000"
            plain
            autofocus
          />
          <p v-if="error" role="alert" class="flex items-start gap-2 rounded-lg bg-destructive/10 px-3 py-2.5 text-sm text-destructive">
            <TriangleAlert class="mt-0.5 size-4 shrink-0" aria-hidden="true" />{{ error }}
          </p>
          <Button type="submit" size="lg" class="h-11 w-full text-[15px] md:h-10" :disabled="form.isSubmitting.value">
            <LoaderCircle v-if="form.isSubmitting.value" class="animate-spin" aria-hidden="true" />
            {{ t('auth.totp.submit') }}
          </Button>
          <Button type="button" variant="ghost" class="w-full" @click="backToPassword">
            <ArrowLeft aria-hidden="true" /> {{ t('auth.totp.back') }}
          </Button>
        </form>
      </template>
    </div>
    <p v-if="DEMO" class="mt-4 text-center text-xs text-muted-foreground">{{ t('auth.demoHint') }}</p>
  </div>
</template>
