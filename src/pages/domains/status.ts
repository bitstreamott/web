import type { Certificate, DomainCheck } from '@/api/types'

export type AddressState = 'checking' | 'ok' | 'visible' | 'missing' | 'proxy_off' | 'proxy_on' | 'cert'

/** What to say about an address, the worst thing first. null when it was not checked. */
export function statusOf(check: DomainCheck | undefined, cert: Certificate | undefined, checking: boolean): AddressState | null {
  if (cert?.status === 'failed') return 'cert'
  if (!check) return checking ? 'checking' : null
  if (check.status !== 'ok') return check.status
  return check.want === 'proxied' ? 'ok' : 'visible'
}
export const isProblem = (s: AddressState | null) => s !== null && s !== 'ok' && s !== 'visible' && s !== 'checking'
