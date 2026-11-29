import { CircleX, Info, TriangleAlert } from '@lucide/vue'
import { computed, type Ref } from 'vue'
import { useI18n } from 'vue-i18n'
import type { Dashboard } from '@/api/types'

/** What needs a person's attention, built from GET /dashboard. Used by the dashboard and the Alerts page. */
export type Severity = 'critical' | 'warning' | 'info'
export interface Attention {
  key: string
  text: string
  to?: string
  severity: Severity
}

export const sev = {
  critical: { icon: CircleX, cls: 'text-destructive' },
  warning: { icon: TriangleAlert, cls: 'text-warning-foreground dark:text-warning' },
  info: { icon: Info, cls: 'text-info' },
} as const

export function useAttention(d: Ref<Dashboard | undefined>) {
  const { t, te } = useI18n()
  return computed<Attention[]>(() => {
    const v = d.value
    if (!v) return []
    const out: Attention[] = []
    // Server alerts carry a code: translate it.
    for (const [i, a] of (v.alerts ?? []).entries()) {
      if (!a.code || !te(`ops.dash.alerts.${a.code}`)) continue
      const n = Number(a.params?.count ?? 0)
      out.push({ key: `a${i}`, text: t(`ops.dash.alerts.${a.code}`, { ...a.params, count: n }, n), to: a.link ?? undefined, severity: a.severity ?? 'warning' })
    }
    const red = (v.problem_streams ?? []).filter((s) => s.color === 'red').length
    const yellow = (v.problem_streams ?? []).filter((s) => s.color === 'yellow').length
    if (red) out.push({ key: 'red', text: t('dashboard.attention.items.offline', { count: red }, red), to: '/streams?status=error', severity: 'critical' })
    if (yellow) out.push({ key: 'yellow', text: t('ops.dash.attention.unstable', { count: yellow }, yellow), to: '/streams', severity: 'warning' })
    const offline = (v.nodes ?? []).filter((n) => n.status === 'offline').length
    if (offline && !(v.alerts ?? []).some((a) => a.code === 'node_offline'))
      out.push({ key: 'nodes', text: t('ops.dash.attention.nodesOffline', { count: offline }, offline), to: '/nodes', severity: 'critical' })
    const hot = (v.nodes ?? []).filter((n) => n.status === 'online' && ((n.cpu_pct ?? 0) >= 85 || (n.mem_pct ?? 0) >= 90)).length
    if (hot) out.push({ key: 'hot', text: t('dashboard.attention.items.nodeLoad', { count: hot }, hot), to: '/nodes', severity: 'warning' })
    const tickets = v.totals.open_tickets ?? 0
    if (tickets) out.push({ key: 'tickets', text: t('dashboard.attention.items.tickets', { count: tickets }, tickets), to: '/tickets', severity: 'info' })
    return out
  })
}
