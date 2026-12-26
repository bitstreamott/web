import { defineStore } from 'pinia'
import { computed, ref } from 'vue'
import { authApi } from '@/api/auth'
import { adoptToken, ApiError, configureSession, refreshSession, restoreSession, setAccessToken } from '@/api/client'
import type { Role, TokenResponse, User } from '@/api/types'
import { router } from '@/router'

export const DEMO = import.meta.env.VITE_DEMO === 'true'

function demoUser(username: string): User {
  const reseller = username.toLowerCase().startsWith('reseller')
  return {
    id: reseller ? 2 : 1,
    username: username || 'admin',
    email: reseller ? 'juliana@example.com' : 'admin@example.com',
    role: reseller ? 'reseller' : 'admin',
    credits: reseller ? 42 : 0,
    permissions: reseller ? ['lines:read', 'lines:write', 'users:read', 'users:write'] : [],
    totp_enabled: false,
    group: { id: reseller ? 2 : 1, name: reseller ? 'Resellers' : 'Administrators' },
    locale: 'en',
  }
}

export const useAuthStore = defineStore('auth', () => {
  const user = ref<User | null>(null)
  const ready = ref(false)
  /** Set when the session ended on its own, so the login page can explain why. */
  const expired = ref(false)
  let timer: ReturnType<typeof setTimeout> | undefined

  const isAuthenticated = computed(() => user.value !== null)
  const role = computed<Role | null>(() => user.value?.role ?? null)

  /** UI only: hides what the role cannot do. The server enforces every permission on its own. */
  function can(permission: string): boolean {
    if (DEMO && user.value?.role === 'admin') return true
    // Not finished: the platform turns the 24/7 channels on per license.
    if (permission === 'channels_247') return Boolean(user.value?.channels_247) && can('streams:read')
    return (user.value?.permissions ?? []).includes(permission)
  }
  const isOwner = computed(() => user.value?.group.builtin === 'owner')

  /** Refresh one minute before the access token runs out, so requests rarely hit a 401. */
  function schedule(t: { expires_in: number }) {
    clearTimeout(timer)
    timer = setTimeout(() => void refreshSession(), Math.max(10, t.expires_in - 60) * 1000)
  }

  function clear() {
    clearTimeout(timer)
    if (DEMO) sessionStorage.removeItem('bs-demo-user')
    setAccessToken(null)
    user.value = null
  }

  configureSession({
    onRefreshed: schedule,
    onExpired: () => {
      if (!user.value) return
      clear()
      expired.value = true
      const current = router.currentRoute.value
      void router.push({ name: 'login', query: { redirect: current.fullPath } })
    },
    onTwoFactorRequired: () => {
      if (!user.value || user.value.totp_required) return
      user.value = { ...user.value, totp_required: true }
      void router.push({ name: 'twofaRequired', query: { redirect: router.currentRoute.value.fullPath } })
    },
    onPasswordRequired: () => {
      if (!user.value || user.value.password_change_required) return
      user.value = { ...user.value, password_change_required: true }
      void router.push({ name: 'passwordRequired', query: { redirect: router.currentRoute.value.fullPath } })
    },
  })

  /** Called once by the router before the first navigation: restores the session from the refresh cookie. */
  async function init() {
    if (ready.value) return
    try {
      if (DEMO) {
        // Demo only: keep the fake session across reloads.
        const saved = sessionStorage.getItem('bs-demo-user')
        if (saved) start(demoSession(JSON.parse(saved) as User))
        return
      }
      // Reuses a live token from another tab when there is one; refreshes otherwise.
      const t = await restoreSession()
      if (t) {
        schedule(t)
        user.value = await authApi.me()
      }
    } catch {
      clear()
    } finally {
      ready.value = true
    }
  }

  function demoSession(u: User): TokenResponse {
    return { access_token: 'demo', token_type: 'Bearer', expires_in: 3600, user: u }
  }

  function start(session: TokenResponse) {
    if (DEMO) setAccessToken(session.access_token)
    else adoptToken(session)
    schedule(session)
    user.value = session.user
    expired.value = false
    if (DEMO) sessionStorage.setItem('bs-demo-user', JSON.stringify(session.user))
  }

  /**
   * Signs in. Returns true when the account has 2FA and the code is still needed:
   * call again with the same credentials plus `totpCode`.
   */
  async function login(username: string, password: string, totpCode?: string): Promise<boolean> {
    if (DEMO) {
      if (password === '000000' && !totpCode) return true
      start(demoSession(demoUser(username)))
      return false
    }
    try {
      start(await authApi.login({ username, password, totp_code: totpCode }))
      return false
    } catch (e) {
      if (!totpCode && e instanceof ApiError && e.code === 'totp_required') return true
      throw e
    }
  }

  async function logout() {
    try {
      if (!DEMO) await authApi.logout()
    } finally {
      clear()
      await router.push({ name: 'login' })
    }
  }

  return { user, ready, expired, isAuthenticated, role, can, isOwner, init, start, login, logout }
})
