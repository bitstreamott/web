import { authApi } from '@/api/auth'
import { DEMO, useAuthStore } from '@/stores/auth'

/**
 * Welcome screen shown once after the first setup (admins), then reachable from the user menu.
 * The server flag (`welcome_seen` on /me) wins; localStorage covers old servers and demo mode.
 * The onboarding tour waits for it: the welcome page lives outside the app layout,
 * so the tour only starts once the user is back on the dashboard.
 */
function key() {
  return `bs-welcome-seen:${useAuthStore().user?.id ?? 'anon'}`
}

export function welcomeSeen(): boolean {
  if (useAuthStore().user?.welcome_seen) return true
  try {
    return Boolean(localStorage.getItem(key()))
  } catch {
    return true // no storage and no server flag: do not risk showing it on every visit
  }
}

/** Only admins get it on their own; anyone can open it from the user menu. */
export function shouldShowWelcome(): boolean {
  return useAuthStore().role === 'admin' && !welcomeSeen()
}

export function markWelcomeSeen() {
  try {
    localStorage.setItem(key(), '1')
  } catch {
    // the server flag below still counts
  }
  const auth = useAuthStore()
  if (auth.user && !auth.user.welcome_seen) {
    auth.user.welcome_seen = true
    if (!DEMO) authApi.updateMe({ welcome_seen: true }).catch(() => {})
  }
}
