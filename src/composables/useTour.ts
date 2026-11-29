import { ref } from 'vue'
import { authApi } from '@/api/auth'
import { DEMO, useAuthStore } from '@/stores/auth'

/**
 * Onboarding tour state. Steps point at elements with data-tour="<target>".
 * Steps whose target is not on screen (e.g. sidebar on phones) are skipped.
 * Text lives in tour.<role>.<key or target>.title / .body.
 */
export interface TourStep {
  target: string
  /** Text key when it differs from target (two steps on the same element). */
  key?: string
  /** Last step: the main button opens this page, the first thing to do. */
  to?: string
}

const ADMIN: TourStep[] = [
  { target: 'sidebar' },
  { target: 'search' },
  { target: 'alerts' },
  { target: 'attention' },
  { target: 'nav-streams' },
  { target: 'nav-nodes' },
  { target: 'nav-lines' },
  { target: 'user-menu' },
  { target: 'nav-streams', key: 'firstChannel', to: '/streams/new' },
]

const RESELLER: TourStep[] = [
  { target: 'balance' },
  { target: 'new-line' },
  { target: 'nav-lines' },
  { target: 'nav-expiring' },
  { target: 'user-menu' },
  { target: 'new-line', key: 'firstLine', to: '/lines/new' },
]

export const tour = {
  active: ref(false),
  index: ref(0),
  steps: ref<TourStep[]>([]),
  role: ref<'admin' | 'reseller'>('admin'),
}

function doneKey() {
  const auth = useAuthStore()
  return `bs-tour-done:${auth.user?.id ?? 'anon'}`
}

export function findTarget(target: string): HTMLElement | null {
  // Several elements can share a target (sidebar link and bottom bar link). Use the visible one.
  for (const el of document.querySelectorAll<HTMLElement>(`[data-tour="${target}"]`)) {
    const r = el.getBoundingClientRect()
    if (r.width > 0 && r.height > 0) return el
  }
  return null
}

export function startTour() {
  const auth = useAuthStore()
  tour.role.value = auth.role === 'reseller' ? 'reseller' : 'admin'
  const steps = (tour.role.value === 'reseller' ? RESELLER : ADMIN).filter((s) => findTarget(s.target))
  if (!steps.length) return
  tour.steps.value = steps
  tour.index.value = 0
  tour.active.value = true
}

export function endTour() {
  tour.active.value = false
  try {
    localStorage.setItem(doneKey(), '1')
  } catch {
    // not saved locally, the server flag below still counts
  }
  const auth = useAuthStore()
  if (auth.user && !auth.user.setup_tour_done) {
    auth.user.setup_tour_done = true
    if (!DEMO) authApi.updateMe({ setup_tour_done: true }).catch(() => {})
  }
}

/** First visit only. */
export function maybeStartTour() {
  if (useAuthStore().user?.setup_tour_done) return
  try {
    if (localStorage.getItem(doneKey())) return
  } catch {
    return
  }
  startTour()
}
