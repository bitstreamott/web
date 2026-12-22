import { useI18n } from 'vue-i18n'

export const GROUPS = ['dead', 'unstable', 'outages'] as const
export type Group = (typeof GROUPS)[number]
export const DOT = { dead: 'bg-destructive', unstable: 'bg-warning', outages: 'bg-info' } as const

/** Error code of the node in plain words. */
export function useReason() {
  const { t, te } = useI18n()
  return (code: string) => t(`content.reasons.${te(`content.reasons.${code}`) ? code : 'unavailable'}`)
}
