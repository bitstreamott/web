<script setup lang="ts">
import { Play, RotateCw, Trash2, Tv } from '@lucide/vue'
import { useForm } from 'vee-validate'
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { toast } from 'vue-sonner'
import { z } from 'zod'
import CopyField from '@/components/common/CopyField.vue'
import DataTable from '@/components/common/DataTable.vue'
import type { Column } from '@/components/common/data-table'
import EmptyState from '@/components/common/EmptyState.vue'
import PageHeader from '@/components/common/PageHeader.vue'
import QrCode from '@/components/common/QrCode.vue'
import ResponsiveDialog from '@/components/common/ResponsiveDialog.vue'
import StatusBadge, { type Status } from '@/components/common/StatusBadge.vue'
import FormInput from '@/components/form/FormInput.vue'
import FormSelect from '@/components/form/FormSelect.vue'
import FormSwitch from '@/components/form/FormSwitch.vue'
import FormTextarea from '@/components/form/FormTextarea.vue'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { confirm } from '@/composables/useConfirm'
import { useFormat } from '@/composables/useFormat'
import { msg, zodForm } from '@/lib/zod-form'

/**
 * Dev-only gallery of the building blocks (route /dev/components, only in dev or demo builds).
 * Copy from here when building a page. Texts live under dev.* in en.json only.
 */
const { t } = useI18n()
const fmt = useFormat()

interface Row {
  id: number
  name: string
  status: Status
  mode: string
  viewers: number
  bitrate: number
  uptime: number
}
const statuses: Status[] = ['online', 'online', 'online', 'offline', 'starting', 'idle', 'disabled', 'error']
const all: Row[] = Array.from({ length: 137 }, (_, i) => ({
  id: i + 1,
  name: `Channel ${String(i + 1).padStart(3, '0')}`,
  status: statuses[i % statuses.length] ?? 'online',
  mode: ['FFmpeg', 'LLOD', 'Direct'][i % 3] ?? 'FFmpeg',
  viewers: (i * 37) % 420,
  bitrate: 1.5e6 + ((i * 7919) % 6000) * 1000,
  uptime: (i * 9173) % 400000,
}))

// In a real page these four refs come from the URL and feed a useQuery.
const page = ref(1)
const perPage = ref(25)
const sort = ref('')
const search = ref('')
const selected = ref<(string | number)[]>([])

const filtered = computed(() => {
  let rows = all.filter((r) => r.name.toLowerCase().includes(search.value.toLowerCase()))
  if (sort.value) {
    const desc = sort.value.startsWith('-')
    const key = sort.value.replace('-', '') as keyof Row
    rows = [...rows].sort((a, b) => (a[key] > b[key] ? 1 : -1) * (desc ? -1 : 1))
  }
  return rows
})
const rows = computed(() => filtered.value.slice((page.value - 1) * perPage.value, page.value * perPage.value))

const columns = computed<Column[]>(() => [
  { key: 'name', label: t('dev.cols.name'), sortable: true, mobile: 'title', hideable: false },
  { key: 'status', label: t('dev.cols.status'), mobile: 'badge' },
  { key: 'mode', label: t('dev.cols.mode') },
  { key: 'viewers', label: t('dev.cols.viewers'), sortable: true, align: 'right' },
  { key: 'bitrate', label: t('dev.cols.bitrate'), sortable: true, align: 'right' },
  { key: 'uptime', label: t('dev.cols.uptime'), align: 'right', defaultHidden: true },
])

async function bulkDelete(keys: (string | number)[], clear: () => void) {
  const ok = await confirm({
    title: t('dev.confirm.title', { count: keys.length }, keys.length),
    description: t('dev.confirm.body'),
    confirmText: t('dev.confirm.action', { count: keys.length }, keys.length),
    destructive: true,
  })
  if (ok) {
    toast.success(t('dev.deleted', { count: keys.length }, keys.length))
    clear()
  }
}

const dialogOpen = ref(false)
const form = useForm({
  validationSchema: zodForm(
    z.object({
      name: z.string().trim().min(2, msg('validation.minLength', { min: 2 })),
      mode: z.enum(['ffmpeg', 'llod_ffmpeg', 'llod', 'direct']),
      onDemand: z.boolean(),
      notes: z.string().optional(),
    }),
  ),
  initialValues: { name: '', mode: 'ffmpeg' as const, onDemand: true, notes: '' },
})
const save = form.handleSubmit(() => {
  dialogOpen.value = false
  toast.success(t('dev.saved'))
})

const allStatuses: Status[] = ['online', 'starting', 'offline', 'error', 'idle', 'disabled', 'active', 'trial', 'expired', 'blocked']
</script>

<template>
  <PageHeader :title="t('dev.title')" :description="t('dev.subtitle')">
    <template #actions>
      <Button @click="dialogOpen = true">{{ t('dev.openDialog') }}</Button>
    </template>
  </PageHeader>

  <div class="grid gap-6">
    <Card>
      <CardHeader><CardTitle>DataTable</CardTitle></CardHeader>
      <CardContent>
        <DataTable
          v-model:page="page"
          v-model:per-page="perPage"
          v-model:sort="sort"
          v-model:search="search"
          v-model:selected="selected"
          :columns="columns"
          :rows="rows"
          row-key="id"
          :total="filtered.length"
          selectable
          storage-key="dev-streams"
          :label="t('dev.tableLabel')"
        >
          <template #cell-name="{ row }">
            <span class="flex items-center gap-2 font-medium"><Tv class="size-4 text-muted-foreground" aria-hidden="true" />{{ row.name }}</span>
          </template>
          <template #cell-status="{ row }"><StatusBadge :status="row.status" size="sm" /></template>
          <template #cell-bitrate="{ row }">{{ fmt.bitrate(row.bitrate) }}</template>
          <template #cell-viewers="{ row }">{{ fmt.number(row.viewers) }}</template>
          <template #cell-uptime="{ row }">{{ fmt.duration(row.uptime) }}</template>
          <template #bulk="{ keys, clear }">
            <Button size="sm" variant="outline"><RotateCw /> {{ t('dev.restart') }}</Button>
            <Button size="sm" variant="destructive" @click="bulkDelete(keys, clear)"><Trash2 /> {{ t('common.delete') }}</Button>
          </template>
          <template #actions="{ row }">
            <Button size="icon-sm" variant="ghost" :aria-label="t('dev.restartRow', { name: row.name })"><RotateCw /></Button>
            <Button size="icon-sm" variant="ghost" :aria-label="t('dev.playRow', { name: row.name })"><Play /></Button>
          </template>
        </DataTable>
      </CardContent>
    </Card>

    <div class="grid gap-6 lg:grid-cols-2">
      <Card>
        <CardHeader><CardTitle>StatusBadge</CardTitle></CardHeader>
        <CardContent class="flex flex-wrap gap-2">
          <StatusBadge v-for="s in allStatuses" :key="s" :status="s" />
          <StatusBadge status="offline" :reason="t('dev.reason')" />
        </CardContent>
      </Card>
      <Card>
        <CardHeader><CardTitle>CopyField + QrCode</CardTitle></CardHeader>
        <CardContent class="flex flex-col gap-4 sm:flex-row">
          <div class="flex flex-1 flex-col gap-3">
            <CopyField :label="t('dev.server')" value="http://tv.example.com:8080" mono />
            <CopyField :label="t('auth.password')" value="k7m2p9xq" secret mono />
          </div>
          <QrCode value="http://tv.example.com:8080/get.php?username=demo&password=demo&type=m3u_plus" :label="t('dev.qr')" :size="200" />
        </CardContent>
      </Card>
    </div>

    <EmptyState :icon="Tv" :title="t('empty.streams.title')" :description="t('empty.streams.body')">
      <Button>{{ t('empty.streams.action') }}</Button>
    </EmptyState>
  </div>

  <ResponsiveDialog v-model:open="dialogOpen" :title="t('dev.dialogTitle')" :description="t('dev.dialogBody')">
    <form id="dev-form" class="flex flex-col gap-4 pb-2" novalidate @submit="save">
      <FormInput name="name" :label="t('dev.cols.name')" />
      <FormSelect
        name="mode"
        :label="t('dev.cols.mode')"
        :options="[
          { value: 'ffmpeg', label: 'FFmpeg' },
          { value: 'llod', label: 'LLOD' },
          { value: 'direct', label: 'Direct' },
        ]"
      />
      <FormSwitch name="onDemand" :label="t('dev.onDemand')" :description="t('dev.onDemandHint')" />
      <FormTextarea name="notes" :label="t('dev.notes')" :rows="3" />
    </form>
    <template #footer>
      <Button variant="outline" size="lg" @click="dialogOpen = false">{{ t('common.cancel') }}</Button>
      <Button type="submit" form="dev-form" size="lg">{{ t('common.save') }}</Button>
    </template>
  </ResponsiveDialog>
</template>
