import { useQuery } from '@tanstack/vue-query'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { modulesApi } from '@/api/modules'
import type { ModuleNotice } from '@/api/types'
import { useAuthStore } from '@/stores/auth'

/** Notices of plugins (GET /modules/notices), for the bell and the Alerts page. Text in the panel language. */
export function useNotices() {
  const auth = useAuthStore()
  const { locale } = useI18n()
  const q = useQuery({
    queryKey: ['modules', 'notices'],
    queryFn: modulesApi.notices,
    enabled: computed(() => auth.role === 'admin' && auth.can('modules:read')),
    refetchInterval: 60_000,
    meta: { silent: true },
  })
  const pick = (text: ModuleNotice['body']) => text?.[locale.value] || text?.en || ''
  return computed(() =>
    (q.data.value?.data ?? []).map((n) => ({
      ...n,
      id: `${n.module_id}/${n.key}@${n.updated_at}`,
      title: pick(n.title),
      body: pick(n.body),
      // Only pages of the panel (the server checks it too).
      link: /^\/(?!\/)/.test(n.link) ? n.link : undefined,
    })),
  )
}
export type Notice = ReturnType<typeof useNotices>['value'][number]
