import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { authApi } from '@/api/auth'
import { DEMO, useAuthStore } from '@/stores/auth'

/** Placeholders a reseller can use in the WhatsApp message. {url} also works, as another name for {server}. */
export const VARS = ['name', 'server', 'username', 'password', 'm3u', 'expires'] as const

/**
 * The share message: the user's own (GET /me share_template), else the panel
 * default (share_template_default, set by an admin), else the built-in text in
 * the current language. Saved on the server, so it follows the user around.
 */
export function useWaTemplate() {
  const { t } = useI18n()
  const auth = useAuthStore()
  // Passing each placeholder as its own value keeps "{name}" in the text instead of letting vue-i18n fill it.
  const builtIn = computed(() => t('ops.access.waTemplate', Object.fromEntries(VARS.map((v) => [v, `{${v}}`]))))
  const defaultTemplate = computed(() => auth.user?.share_template_default || builtIn.value)
  const template = computed(() => auth.user?.share_template || defaultTemplate.value)
  async function save(v: string) {
    const own = v.trim() && v !== defaultTemplate.value ? v : null
    if (DEMO && auth.user) auth.user = { ...auth.user, share_template: own }
    else auth.user = await authApi.updateMe({ share_template: own })
  }
  return { template, defaultTemplate, builtIn, save, reset: () => save(''), VARS }
}
