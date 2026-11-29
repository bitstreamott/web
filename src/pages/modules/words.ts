import { i18n } from '@/i18n'

/** Plain words for what a module asks for. Unknown codes (newer modules) show as sent. */
function word(prefix: string, code: string): string {
  const k = `${prefix}.${code.replace(/[:.]/g, '_')}`
  return i18n.global.te(k) ? i18n.global.t(k) : code
}

export const permText = (p: string) => word('modules.perm', p)
export const filterText = (f: string) => word('modules.filter', f)
export const eventText = (e: string) => word('modules.event', e)
export const problemText = (p: string) => word('modules.problem', p)
export const warningText = (w: string) => word('modules.warning', w)

export const inputCls =
  'h-11 w-full rounded-lg border border-input bg-card px-3 text-base outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 aria-invalid:border-destructive md:h-9 md:text-sm dark:bg-input/30'
