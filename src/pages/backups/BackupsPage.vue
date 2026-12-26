<script setup lang="ts">
import { useAuthStore } from '@/stores/auth'
import { CircleCheck, Clock, DatabaseBackup, Download, History, LoaderCircle, Plus, Send, Trash2, TriangleAlert, Upload } from '@lucide/vue'
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/vue-query'
import { useForm } from 'vee-validate'
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { toast } from 'vue-sonner'
import { z } from 'zod'
import { backupDestinationsApi } from '@/api/backupDestinations'
import { ApiError } from '@/api/client'
import { errorMessage, toastError } from '@/api/errors'
import { backupsApi } from '@/api/ops'
import type { Backup } from '@/api/types'
import DataTable from '@/components/common/DataTable.vue'
import type { Column } from '@/components/common/data-table'
import EmptyState from '@/components/common/EmptyState.vue'
import PageHeader from '@/components/common/PageHeader.vue'
import QueryError from '@/components/common/QueryError.vue'
import ResponsiveDialog from '@/components/common/ResponsiveDialog.vue'
import FormInput from '@/components/form/FormInput.vue'
import FormSwitch from '@/components/form/FormSwitch.vue'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { confirm } from '@/composables/useConfirm'
import { useFormat } from '@/composables/useFormat'
import { useListState } from '@/composables/useListState'
import { zodForm } from '@/lib/zod-form'
import DestinationsCard from './DestinationsCard.vue'
import RestoreDialog from './RestoreDialog.vue'
import ScheduleCard from './ScheduleCard.vue'
import { useDestinations } from './useDestinations'

const { t } = useI18n()
const auth = useAuthStore()
const fmt = useFormat()
const qc = useQueryClient()
const list = useListState({ perPage: 25 })
const key = ['ops', 'backups']

const q = useQuery({
  queryKey: [...key, list.params],
  queryFn: () => backupsApi.list(list.params.value),
  placeholderData: keepPreviousData,
  // Poll only while a backup is still being made or sent (one that waits hours for a retry does not count).
  refetchInterval: (query) =>
    query.state.data?.data.some((b) => b.status === 'running' || b.sends.some((s) => s.status === 'sending' || (s.status === 'pending' && !s.error_code))) ? 3000 : false,
  meta: { silent: true },
})
const rows = computed(() => q.data.value?.data ?? [])
const { list: destinations } = useDestinations()

const sendStyle = {
  pending: 'text-muted-foreground',
  sending: 'text-info',
  sent: 'text-success',
  failed: 'text-destructive',
} as const
const sendIcon = { pending: Clock, sending: LoaderCircle, sent: CircleCheck, failed: TriangleAlert } as const
type Sent = Backup['sends'][number]
const sendLabel = (s: Sent) => t(`backupDestinations.status.${s.status === 'pending' && s.error_code ? 'retry' : s.status}`)
const canSend = (b: Backup) => destinations.value.some((d) => d.enabled && !b.sends.some((s) => s.destination_id === d.id && s.status !== 'failed'))
const send = useMutation({
  mutationFn: (b: Backup) => backupDestinationsApi.send(b.id),
  onSuccess: () => toast.success(t('backupDestinations.queued')),
  onSettled: () => qc.invalidateQueries({ queryKey: key }),
})

const statusStyle = {
  running: { icon: LoaderCircle, cls: 'bg-info/12 text-info ring-info/25' },
  done: { icon: CircleCheck, cls: 'bg-success/12 text-success ring-success/25' },
  failed: { icon: TriangleAlert, cls: 'bg-destructive/10 text-destructive ring-destructive/25' },
} as const
const columns = computed<Column[]>(() => [
  { key: 'filename', label: t('ops.backups.file'), mobile: 'title', hideable: false, class: 'font-mono text-[13px]' },
  { key: 'status', label: t('ops.backups.status'), mobile: 'badge', hideable: false },
  { key: 'kind', label: t('ops.backups.kind'), mobile: 'meta' },
  ...(destinations.value.length ? [{ key: 'sends', label: t('backupDestinations.sentTo'), mobile: 'meta' } as const] : []),
  { key: 'size_bytes', label: t('ops.backups.size'), align: 'right', mobile: 'meta' },
  { key: 'created_by', label: t('ops.backups.by'), mobile: 'meta' },
  { key: 'created_at', label: t('ops.backups.created'), mobile: 'meta' },
])

// Create
const open = ref(false)
const schema = z.object({ include_history: z.boolean(), note: z.string().trim().max(200).optional() })
const form = useForm({ validationSchema: zodForm(schema), initialValues: { include_history: false, note: '' } })
const create = useMutation({
  mutationFn: (v: z.output<typeof schema>) => backupsApi.create({ include_history: v.include_history, note: v.note || undefined }),
  onSuccess: () => {
    toast.success(t('ops.backups.started'))
    open.value = false
    form.resetForm()
    void qc.invalidateQueries({ queryKey: key })
  },
})
const submit = form.handleSubmit((v) => create.mutate(v))

const downloading = ref<number | null>(null)
async function download(b: Backup) {
  downloading.value = b.id
  try {
    await backupsApi.download(b)
  } catch {
    toast.error(t('ops.backups.downloadFailed'))
  } finally {
    downloading.value = null
  }
}

async function remove(b: Backup) {
  const ok = await confirm({
    title: t('ops.backups.removeTitle'),
    description: t('ops.backups.removeBody', { name: b.filename }),
    confirmText: t('ops.backups.remove'),
    destructive: true,
  })
  if (!ok) return
  try {
    await backupsApi.remove(b.id)
    toast.success(t('ops.backups.removed'))
  } catch (e) {
    toastError(e)
  }
  void qc.invalidateQueries({ queryKey: key })
}

const restoring = ref<Backup | null>(null)

// Upload a file of this panel, or of the one that moves to this server.
const uploadOpen = ref(false)
const file = ref<File | null>(null)
// Asked only when the file is of a panel with another license.
const askLicense = ref(false)
const license = ref('')
const uploadError = ref('')
function pick(f: File | null) {
  file.value = f
  askLicense.value = false
  license.value = uploadError.value = ''
}
watch(uploadOpen, () => pick(null))
const upload = useMutation({
  mutationFn: (f: File) => backupsApi.upload(f, license.value.trim() || undefined),
  meta: { silent: true },
  onMutate: () => (uploadError.value = ''),
  onError: (e) => {
    if (e instanceof ApiError && e.code === 'backup_other_license') askLicense.value = true
    else if (e instanceof ApiError && e.code === 'validation_failed' && askLicense.value) uploadError.value = t('ops.backups.uploadLicenseBad')
    else uploadError.value = errorMessage(e)
  },
  onSuccess: () => {
    toast.success(t('ops.backups.uploaded'))
    uploadOpen.value = false
    file.value = null
    void qc.invalidateQueries({ queryKey: key })
  },
})
</script>

<template>
  <PageHeader :title="t('ops.backups.title')" :description="t('ops.backups.description')">
    <template #actions>
      <Button v-if="auth.can('backups:write')" variant="outline" class="h-10 md:h-8" @click="uploadOpen = true"><Upload /> {{ t('ops.backups.upload') }}</Button>
      <Button v-if="auth.can('backups:write')" class="h-10 md:h-8" @click="open = true"><Plus /> {{ t('ops.backups.create') }}</Button>
    </template>
  </PageHeader>

  <div class="flex flex-col gap-6">
    <section :aria-label="t('ops.backups.title')">
      <QueryError v-if="q.isError.value" :error="q.error.value" @retry="q.refetch()" />
      <DataTable
        v-else
        v-model:page="list.page.value"
        v-model:per-page="list.perPage.value"
        :columns="columns"
        :rows="rows"
        row-key="id"
        :total="q.data.value?.meta.total ?? 0"
        :loading="q.isFetching.value && !q.data.value"
        :refreshing="q.isPlaceholderData.value"
        :label="t('ops.backups.title')"
        :per-page-options="[25, 50, 100]"
        storage-key="backups"
      >
        <template #cell-status="{ row }">
          <span class="inline-flex flex-col items-start gap-0.5">
            <span :class="['inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium whitespace-nowrap ring-1 ring-inset', statusStyle[row.status].cls]">
              <component :is="statusStyle[row.status].icon" :class="['size-3.5', row.status === 'running' && 'animate-spin motion-reduce:animate-none']" aria-hidden="true" />
              {{ t(`ops.backups.statuses.${row.status}`) }}
            </span>
            <span v-if="row.status === 'failed' && (row.error_code || row.error)" class="max-w-56 truncate text-xs text-muted-foreground" :title="row.error">{{ row.error_code ? t(`errors.${row.error_code}`) : row.error }}</span>
          </span>
        </template>
        <template #cell-kind="{ row }">
          <Badge variant="outline">{{ t(`ops.backups.kinds.${row.kind}`) }}</Badge>
        </template>
        <template #cell-sends="{ row }">
          <span v-if="!row.sends.length">-</span>
          <span v-else class="flex flex-col gap-0.5">
            <span
              v-for="s in row.sends"
              :key="s.destination_id"
              class="inline-flex items-center gap-1 text-xs"
              :title="s.error_code ? t(`backupDestinations.errors.${s.error_code}`) : s.sent_at ? fmt.dateTime(s.sent_at) : undefined"
            >
              <component
                :is="sendIcon[s.status]"
                :class="['size-3.5 shrink-0', sendStyle[s.status], s.status === 'sending' && 'animate-spin motion-reduce:animate-none']"
                aria-hidden="true"
              />
              <span class="max-w-32 truncate">{{ s.name }}</span>
              <span class="text-muted-foreground">{{ sendLabel(s) }}</span>
            </span>
          </span>
        </template>
        <template #cell-size_bytes="{ row }">{{ row.size_bytes != null ? fmt.bytes(row.size_bytes) : '-' }}</template>
        <template #cell-created_by="{ row }">{{ row.created_by?.username ?? t('ops.backups.system') }}</template>
        <template #cell-created_at="{ row }">
          <time :datetime="row.created_at" :title="fmt.dateTime(row.created_at)">{{ fmt.relative(row.created_at) }}</time>
        </template>
        <template #actions="{ row }">
          <template v-if="row.status === 'done'">
            <Button
              v-if="auth.can('backups:write') && canSend(row)"
              variant="ghost"
              size="sm"
              :disabled="send.isPending.value"
              :aria-label="t('backupDestinations.sendFor', { name: row.filename })"
              @click="send.mutate(row)"
            >
              <Send /> {{ t('backupDestinations.sendNow') }}
            </Button>
            <Button variant="ghost" size="sm" :disabled="downloading === row.id" :aria-label="t('ops.backups.downloadFor', { name: row.filename })" @click="download(row)">
              <Download /> {{ t('ops.backups.download') }}
            </Button>
            <Button variant="ghost" size="sm" :aria-label="t('ops.backups.restoreFor', { name: row.filename })" @click="restoring = row">
              <History /> {{ t('ops.backups.restore') }}
            </Button>
          </template>
          <Button
            v-if="row.status !== 'running'"
            variant="ghost"
            size="sm"
            class="text-destructive hover:text-destructive"
            :aria-label="t('ops.backups.removeFor', { name: row.filename })"
            @click="remove(row)"
          >
            <Trash2 /> <span class="md:sr-only">{{ t('ops.backups.remove') }}</span>
          </Button>
        </template>
        <template #empty>
          <EmptyState :icon="DatabaseBackup" :title="t('ops.backups.emptyTitle')" :description="t('ops.backups.emptyBody')">
            <Button @click="open = true"><Plus /> {{ t('ops.backups.create') }}</Button>
          </EmptyState>
        </template>
      </DataTable>
    </section>
    <ScheduleCard />
    <DestinationsCard />
  </div>

  <ResponsiveDialog v-model:open="open" :title="t('ops.backups.createTitle')" :description="t('ops.backups.createDescription')">
    <form id="new-backup" class="flex flex-col gap-4" @submit.prevent="submit">
      <FormSwitch name="include_history" :label="t('ops.backups.includeHistory')" :description="t('ops.backups.includeHistoryHint')" />
      <FormInput name="note" :label="t('ops.backups.note')" :placeholder="t('ops.backups.notePlaceholder')" />
    </form>
    <template #footer>
      <Button variant="outline" size="lg" @click="open = false">{{ t('common.cancel') }}</Button>
      <Button type="submit" form="new-backup" size="lg" :disabled="create.isPending.value"><DatabaseBackup /> {{ t('ops.backups.create') }}</Button>
    </template>
  </ResponsiveDialog>

  <ResponsiveDialog v-model:open="uploadOpen" :title="t('ops.backups.uploadTitle')" :description="t('ops.backups.uploadDescription')">
    <form id="upload-backup" class="flex flex-col gap-4" @submit.prevent="file && upload.mutate(file)">
      <p class="flex gap-2 rounded-lg border border-warning/40 bg-warning/10 p-3 text-sm">
        <TriangleAlert class="mt-0.5 size-4 shrink-0 text-warning-foreground dark:text-warning" aria-hidden="true" />
        {{ t('ops.backups.uploadWarning') }}
      </p>
      <div class="flex flex-col gap-1.5">
        <label for="backup-file" class="text-sm font-medium">{{ t('ops.backups.uploadFile') }}</label>
        <input
          id="backup-file"
          type="file"
          accept=".bsb,.enc,application/octet-stream"
          class="text-sm file:mr-3 file:rounded-md file:border file:bg-card file:px-3 file:py-1.5 file:text-sm file:font-medium"
          @change="pick(($event.target as HTMLInputElement).files?.[0] ?? null)"
        />
      </div>
      <div v-if="askLicense" class="flex flex-col gap-1.5">
        <label for="backup-license" class="text-sm font-medium">{{ t('ops.backups.uploadLicense') }}</label>
        <Input id="backup-license" v-model="license" class="font-mono" placeholder="BSL-XXXXX-XXXXX-XXXXX-XXXXX" autocomplete="off" aria-describedby="backup-license-hint" />
        <p id="backup-license-hint" class="text-[13px] text-muted-foreground">{{ t('ops.backups.uploadLicenseHint') }}</p>
      </div>
      <p v-if="uploadError" role="alert" class="rounded-lg bg-destructive/10 px-3 py-2.5 text-sm text-destructive">{{ uploadError }}</p>
    </form>
    <template #footer>
      <Button variant="outline" size="lg" @click="uploadOpen = false">{{ t('common.cancel') }}</Button>
      <Button type="submit" form="upload-backup" size="lg" :disabled="!file || (askLicense && !license.trim()) || upload.isPending.value">
        <LoaderCircle v-if="upload.isPending.value" class="animate-spin" /><Upload v-else /> {{ t('ops.backups.upload') }}
      </Button>
    </template>
  </ResponsiveDialog>

  <RestoreDialog :backup="restoring" @close="restoring = null" />
</template>
