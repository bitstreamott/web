import { toast } from 'vue-sonner'
import { i18n } from '@/i18n'
import { ApiError } from './client'

/** Human message for any error. Known codes have their own string in errors.*. */
export function errorMessage(err: unknown): string {
  const { t, te } = i18n.global
  if (err instanceof ApiError) {
    if (te(`errors.${err.code}`)) return t(`errors.${err.code}`)
    if (err.status === 0) return t('errors.network_error')
    if (err.status === 403) return t('errors.forbidden')
    if (err.status === 404) return t('errors.not_found')
    if (err.status >= 500) return t('errors.server')
    // Never the server text: it is English. Unknown codes get a plain sentence in the user's language.
    if (err.status === 409) return t('errors.conflict')
    if (err.status === 429) return t('errors.rate_limited')
    if (err.status === 400 || err.status === 422) return t('errors.bad_request')
    return t('errors.unknown')
  }
  return t('errors.unknown')
}

export function toastError(err: unknown) {
  // The session-expired flow shows its own message on the login page.
  // The forced 2FA screen explains itself too.
  if (err instanceof ApiError && (err.code === 'session_expired' || err.code === '2fa_enrollment_required')) return
  toast.error(errorMessage(err))
}

/** Translated text for a bare error code (bulk results, alerts). */
export function codeMessage(code: string | undefined): string {
  const { t, te } = i18n.global
  return code && te(`errors.${code}`) ? t(`errors.${code}`) : t('errors.unknown')
}
