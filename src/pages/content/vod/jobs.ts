import { toast } from 'vue-sonner'
import { codeMessage } from '@/api/errors'
import type { VodJobsResult } from '@/api/types'
import { i18n } from '@/i18n'

/** Toast for POST /vod-jobs: how many started, and why the others did not. */
export function jobsToast(r: VodJobsResult) {
  const { t, te } = i18n.global
  if (!r.failed.length) {
    toast.success(t('content.vodJobs.started', { count: r.jobs.length }, r.jobs.length))
    return
  }
  toast.warning(t('content.vodJobs.partial', { ok: r.jobs.length, failed: r.failed.length }), {
    description: r.failed
      .slice(0, 3)
      .map((f) => `#${f.id}: ${te(`errors.${f.code}`) ? codeMessage(f.code) : f.message}`)
      .join('\n'),
  })
}
