import { useStorage } from '@vueuse/core'
import { defineStore } from 'pinia'
import { computed, ref } from 'vue'
import type { Notice } from '@/modules/notices'
import { DEMO } from './auth'

/**
 * Alerts shown in the top bar bell: the notices of plugins, which bring their text. Alerts of the panel
 * itself have a kind, translated by notifications.kinds.<kind>, and only the demo has them for now.
 */
export interface AppNotification {
  id: string
  kind?: 'stream_offline' | 'node_offline' | 'node_high_load' | 'cert_expiring' | 'ticket_new' | 'line_expiring'
  params?: Record<string, string | number>
  text?: string
  /** Who says it (a plugin). */
  from?: string
  severe?: boolean
  at: number
  read: boolean
  /** Route to open on click. */
  to?: string
}

const demo: AppNotification[] = [
  { id: '1', kind: 'stream_offline', params: { name: 'Sports HD 2', source: 2 }, at: Date.now() - 4 * 60_000, read: false, to: '/streams' },
  { id: '2', kind: 'node_high_load', params: { name: 'node-sp-2', cpu: 91 }, at: Date.now() - 22 * 60_000, read: false, to: '/nodes' },
  { id: '3', kind: 'cert_expiring', params: { domain: 'tv.example.com', days: 9 }, at: Date.now() - 3 * 3600_000, read: true, to: '/settings/domains' },
  { id: '4', kind: 'ticket_new', params: { name: 'juliana' }, at: Date.now() - 26 * 3600_000, read: true, to: '/tickets' },
]

export const useNotificationsStore = defineStore('notifications', () => {
  const own = ref<AppNotification[]>(DEMO ? demo : [])
  const notices = ref<Notice[]>([])
  // ponytail: read marks live in this browser. Keep them on the server if people ask to share them.
  const read = useStorage<string[]>('bs-notices-read', [])
  const items = computed<AppNotification[]>(() => [
    ...notices.value.map((n) => ({
      id: n.id,
      text: n.title,
      from: n.module_name,
      severe: n.level === 'critical',
      at: Date.parse(n.updated_at),
      read: read.value.includes(n.id),
      to: n.link ?? '/alerts',
    })),
    ...own.value,
  ])
  const unread = computed(() => items.value.filter((n) => !n.read).length)

  function markRead(id: string) {
    const n = own.value.find((x) => x.id === id)
    if (n) n.read = true
    // Only marks of notices that still exist are kept, so the list never grows.
    else read.value = notices.value.map((x) => x.id).filter((x) => x === id || read.value.includes(x))
  }
  function markAllRead() {
    own.value.forEach((n) => (n.read = true))
    read.value = notices.value.map((n) => n.id)
  }
  return { items, notices, unread, markRead, markAllRead }
})
