<script setup lang="ts">
import { KeyRound, LogOut } from '@lucide/vue'
import { useI18n } from 'vue-i18n'
import { useRoute, useRouter } from 'vue-router'
import { authApi } from '@/api/auth'
import { Button } from '@/components/ui/button'
import PasswordCard from '@/pages/account/PasswordCard.vue'
import { useAuthStore } from '@/stores/auth'

/**
 * The account must choose a new password (Me.password_change_required, or a
 * 403 password_change_required): migrated from XUI, or created by the legacy
 * API with a short password. The server answers only /me, /me/password,
 * logout and refresh until then.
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
  <div class="flex w-full max-w-[520px] flex-col gap-4">
    <div class="rounded-2xl border bg-card p-6 sm:p-8">
      <div class="grid size-11 place-items-center rounded-full bg-warning/15 text-warning">
        <KeyRound class="size-5" aria-hidden="true" />
      </div>
      <h1 class="mt-4 text-xl font-semibold tracking-[-0.02em]">{{ t('auth.passwordRequired.title') }}</h1>
      <p class="mt-2 text-sm text-muted-foreground">{{ t('auth.passwordRequired.body', { user: auth.user?.username ?? '' }) }}</p>
    </div>
    <PasswordCard @done="done" />
    <Button variant="ghost" class="self-center" @click="auth.logout()"><LogOut aria-hidden="true" /> {{ t('auth.twofaRequired.signOut') }}</Button>
  </div>
</template>
