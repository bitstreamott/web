import { shallowRef } from 'vue'
import { toastError } from '@/api/errors'
import { queryClient } from '@/api/query'
import type { ActionDef, Entry } from './sdk'

/** The plugin action whose dialog is open. ModuleActionDialog in the layout shows it. */
export const openAction = shallowRef<{ entry: Entry<ActionDef>; ids: number[] } | null>(null)

/** The plugin may have changed what the page shows. */
export const refreshPage = () => queryClient.invalidateQueries({ type: 'active' })

export async function runAction(entry: Entry<ActionDef>, ids: number[]) {
  if (entry.def.component) {
    openAction.value = { entry, ids }
    return
  }
  try {
    await entry.def.run?.(ids)
    await refreshPage()
  } catch (e) {
    toastError(e)
  }
}
