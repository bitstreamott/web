import { ref } from 'vue'

export interface ConfirmOptions {
  /** Name the thing and the consequence: "Delete 12 channels?" */
  title: string
  description?: string
  /** Verb that says the result: "Delete channels". Never "OK". */
  confirmText: string
  cancelText?: string
  destructive?: boolean
}

interface Pending extends ConfirmOptions {
  resolve: (ok: boolean) => void
}

/** One dialog for the whole app, rendered by <ConfirmDialog /> in the layout. */
export const pendingConfirm = ref<Pending | null>(null)

/** `if (await confirm({...})) doIt()` */
export function confirm(options: ConfirmOptions): Promise<boolean> {
  pendingConfirm.value?.resolve(false)
  return new Promise((resolve) => {
    pendingConfirm.value = { ...options, resolve }
  })
}

export function settleConfirm(ok: boolean) {
  pendingConfirm.value?.resolve(ok)
  pendingConfirm.value = null
}
