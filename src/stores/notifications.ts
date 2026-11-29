import { defineStore } from 'pinia'
import { computed, ref } from 'vue'
import { DEMO } from './auth'

/**
 * Alerts shown in the top bar bell. The backend sends a kind plus params, the text
 * comes from notifications.kinds.<kind> so every alert is translated.
 * ponytail: in-memory list for now. Wire it to GET /notifications + the live event stream when the API lands.
 */
export interface AppNotification {
  id: string
  kind: 'stream_offline' | 'node_offline' | 'node_high_load' | 'cert_expiring' | 'ticket_new' | 'line_expiring'
  params: Record<string, string | number>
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
  const items = ref<AppNotification[]>(DEMO ? demo : [])
  const unread = computed(() => items.value.filter((n) => !n.read).length)

  function markRead(id: string) {
    const n = items.value.find((x) => x.id === id)
    if (n) n.read = true
  }
  function markAllRead() {
    items.value.forEach((n) => (n.read = true))
  }
  return { items, unread, markRead, markAllRead }
})
