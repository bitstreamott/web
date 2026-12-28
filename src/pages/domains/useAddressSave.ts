import { useQueryClient } from '@tanstack/vue-query'
import { ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { ApiError } from '@/api/client'
import { domainsApi } from '@/api/domains'
import { errorMessage } from '@/api/errors'
import { settingsApi } from '@/api/ops'
import type { DomainCheck, DomainDnsChange } from '@/api/types'

export const SAVE_STEPS = ['save', 'dns', 'check'] as const
export type SaveStep = (typeof SAVE_STEPS)[number]

/** The DNS of every address. New records can take a few seconds: up to 4 tries, 5 s apart, while one of `hosts` is missing. */
export async function checkDns(hosts?: string[]): Promise<DomainCheck[]> {
  for (let i = 0; ; i++) {
    const all = await domainsApi.verify()
    if (i === 3 || !all.some((c) => c.status === 'missing' && (!hosts || hosts.includes(c.host)))) return all
    await new Promise((r) => setTimeout(r, 5000))
  }
}

/** Saves addresses in the order that never leaves a half change: Cloudflare accepts, save, DNS records, check. */
export function useAddressSave() {
  const { t, te } = useI18n()
  const qc = useQueryClient()
  const step = ref<SaveStep | null>(null)
  const failed = ref('')
  const fields = ref<Record<string, string>>({})
  const busy = ref(false)
  const pending = ref<{ name: string; name_servers: string[] }[]>([])

  const skipReason = (cs: DomainDnsChange[], hosts: string[]) => {
    const c = cs.find((x) => hosts.includes(x.host) && x.result === 'skipped' && x.reason !== 'external_panel')
    return c ? `${c.host}: ${te(`domainsPlan.dns.reasons.${c.reason}`) ? t(`domainsPlan.dns.reasons.${c.reason}`) : c.reason}` : ''
  }
  function reset() {
    step.value = null
    failed.value = ''
    fields.value = {}
    pending.value = []
  }

  /** True when everything was saved and written. The reason stays in `failed` or `fields` otherwise. */
  async function run(hosts: { host: string; node_id?: number }[], save: () => Promise<unknown>) {
    reset()
    busy.value = true
    step.value = 'save'
    const names = hosts.map((h) => h.host)
    try {
      const prep = hosts.length ? await settingsApi.cloudflarePrepare(hosts) : { connected: false, pending: [] }
      pending.value = prep.pending
      await save()
      if (prep.connected) {
        step.value = 'dns'
        failed.value = skipReason(await domainsApi.dns(), names)
        if (failed.value) return false
      }
      step.value = 'check'
      qc.setQueryData(['domains-verify'], await checkDns(names))
      return true
    } catch (e) {
      fields.value = (e instanceof ApiError ? (e.details as { fields?: Record<string, string> } | undefined)?.fields : undefined) ?? {}
      failed.value = errorMessage(e)
      return false
    } finally {
      busy.value = false
      for (const k of ['domains', 'domain-links', 'nodes', 'cloudflare', 'cloudflare-zones', 'certificates']) void qc.invalidateQueries({ queryKey: [k] })
    }
  }
  return { step, failed, fields, busy, pending, run, reset }
}
