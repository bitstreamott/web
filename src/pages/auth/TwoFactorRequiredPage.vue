<script setup lang="ts">
import { LogOut, ShieldAlert } from '@lucide/vue'
import { useI18n } from 'vue-i18n'
import { useRoute, useRouter } from 'vue-router'
import { authApi } from '@/api/auth'
import { Button } from '@/components/ui/button'
import TwoFactorCard from '@/pages/account/TwoFactorCard.vue'
import { useAuthStore } from '@/stores/auth'

/**
 * The account must turn on 2FA (Me.totp_required, or a 403 2fa_enrollment_required).
 * The server answers only /me, logout, refresh and the 2FA endpoints until then,
 * so the router keeps the user here. Signing out is the only other way out.
 */
const { t } = useI18n()
const auth = useAuthStore()
const route = useRoute()
const router = useRouter()

async function done() {
  auth.user = await authApi.me()
  const to = typeof route.query.redirect === 'string' && route.query.redirect.startsWith('/') ? route.query.redirect : '/'
  await router.replace(to)
}
</script>

<template>
  <div class="flex w-full max-w-[440px] flex-col gap-4">
    <div class="rounded-2xl border bg-card p-6 sm:p-8">
      <div class="grid size-11 place-items-center rounded-full bg-warning/15 text-warning">
        <ShieldAlert class="size-5" aria-hidden="true" />
      </div>
      <h1 class="mt-4 text-xl font-semibold tracking-[-0.02em]">{{ t('auth.twofaRequired.title') }}</h1>
      <p class="mt-2 text-sm text-muted-foreground">{{ t('auth.twofaRequired.body', { user: auth.user?.username ?? '' }) }}</p>
      <p class="mt-2 text-sm text-muted-foreground">{{ t('auth.twofaRequired.apps') }}</p>
    </div>
    <TwoFactorCard @done="done" />
    <Button variant="ghost" class="self-center" @click="auth.logout()"><LogOut aria-hidden="true" /> {{ t('auth.twofaRequired.signOut') }}</Button>
  </div>
</template>
