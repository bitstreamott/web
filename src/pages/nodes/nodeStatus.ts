import type { Status } from '@/components/common/StatusBadge.vue'

/** Node status from the API -> app status words. Maintenance shows as Idle with a reason. */
export function nodeStatus(s: string | undefined): Status {
  switch (s) {
    case 'online':
      return 'online'
    case 'offline':
      return 'offline'
    case 'pending':
      return 'starting'
    case 'maintenance':
      return 'idle'
    default:
      return 'disabled'
  }
}
