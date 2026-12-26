<script setup lang="ts">
import { CircleCheck, KeyRound, LoaderCircle, Pencil, PlugZap, Plus, Trash2, TriangleAlert } from '@lucide/vue'
import { useMutation, useQueryClient } from '@tanstack/vue-query'
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { toast } from 'vue-sonner'
import { backupDestinationsApi, type BackupDestination } from '@/api/backupDestinations'
import { toastError } from '@/api/errors'
import QueryError from '@/components/common/QueryError.vue'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'
import { Switch } from '@/components/ui/switch'
import { confirm } from '@/composables/useConfirm'
import { useFormat } from '@/composables/useFormat'
import { docsLink } from '@/config/docs'
import { useAuthStore } from '@/stores/auth'
import DestinationDialog from './DestinationDialog.vue'
import { useDestinations } from './useDestinations'

/** Places outside the server that also get each automatic backup (S3, SFTP, cloud drives). */
const { t, locale } = useI18n()
const fmt = useFormat()
const auth = useAuthStore()
const qc = useQueryClient()
const canWrite = computed(() => auth.can('backups:write'))
const { q, key, list, limit } = useDestinations()
const refresh = () => qc.invalidateQueries({ queryKey: key })
const docs = computed(() => docsLink('/guides/backups', locale.value))

const place = ({ type, config: c }: BackupDestination) =>
  type === 'sftp' ? `${c.user}@${c.host}:${c.port}/${c.folder ?? ''}` : [c.bucket, c.folder].filter(Boolean).join('/')
const reason = (code: string) => t(`backupDestinations.errors.${code || 'failed'}`)

const dialog = ref(false)
const editing = ref<BackupDestination | null>(null)
function openDialog(d: BackupDestination | null) {
  editing.value = d
  dialog.value = true
}

const testing = ref<number[]>([])
async function test(d: BackupDestination) {
  testing.value.push(d.id)
  try {
    const r = await backupDestinationsApi.test(d.id)
    if (r.ok) toast.success(t('backupDestinations.testOk', { name: d.name }))
    else toast.error(t('backupDestinations.testFailed', { name: d.name, error: reason(r.error_code) }), { description: r.error || undefined, duration: 15000 })
  } catch (e) {
    toastError(e)
  } finally {
    testing.value = testing.value.filter((id) => id !== d.id)
  }
}

function saved(d: BackupDestination) {
  toast.success(t('backupDestinations.saved', { name: d.name }))
  void refresh()
  void test(d)
}

const toggle = useMutation({
  mutationFn: (d: BackupDestination) => backupDestinationsApi.update(d.id, { enabled: !d.enabled }),
  onSuccess: (d) => toast.success(t(d.enabled ? 'backupDestinations.turnedOn' : 'backupDestinations.turnedOff', { name: d.name })),
  onSettled: refresh,
})

async function remove(d: BackupDestination) {
  const ok = await confirm({
    title: t('backupDestinations.removeTitle', { name: d.name }),
    description: t('backupDestinations.removeBody'),
    confirmText: t('backupDestinations.remove'),
    destructive: true,
  })
  if (!ok) return
  try {
    await backupDestinationsApi.remove(d.id)
    toast.success(t('backupDestinations.removed', { name: d.name }))
  } catch (e) {
    toastError(e)
  }
  void refresh()
}
</script>

<template>
  <Card>
    <CardHeader>
      <CardTitle>{{ t('backupDestinations.title') }}</CardTitle>
      <CardDescription>{{ t('backupDestinations.description', { n: limit }) }}</CardDescription>
      <CardAction v-if="canWrite && q.isSuccess.value && list.length < limit">
        <Button class="h-10 md:h-8" @click="openDialog(null)"><Plus /> {{ t('backupDestinations.add') }}</Button>
      </CardAction>
    </CardHeader>
    <CardContent class="flex flex-col gap-4">
      <QueryError v-if="q.isError.value" :error="q.error.value" compact @retry="q.refetch()" />
      <Skeleton v-else-if="q.isPending.value" class="h-20 w-full" />
      <template v-else>
        <p v-if="q.data.value?.available === false" role="alert" class="flex gap-2 rounded-lg border border-warning/40 bg-warning/10 p-3 text-sm">
          <TriangleAlert class="mt-0.5 size-4 shrink-0 text-warning-foreground dark:text-warning" aria-hidden="true" />
          {{ t('backupDestinations.missing') }}
        </p>
        <p v-if="!list.length" class="text-sm text-muted-foreground">{{ t('backupDestinations.empty') }}</p>
        <ul v-else class="flex flex-col divide-y rounded-lg border">
          <li v-for="d in list" :key="d.id" class="flex flex-col gap-3 p-3 md:flex-row md:items-center">
            <div class="flex min-w-0 flex-1 items-start gap-3">
              <Switch
                class="mt-0.5"
                :model-value="d.enabled"
                :disabled="!canWrite || toggle.isPending.value"
                :aria-label="t('backupDestinations.on', { name: d.name })"
                @update:model-value="toggle.mutate(d)"
              />
              <div class="min-w-0 flex-1 space-y-1">
                <p class="flex flex-wrap items-center gap-2 text-sm font-medium">
                  <span class="break-all">{{ d.name }}</span>
                  <Badge variant="outline">{{ t(`backupDestinations.types.${d.type}`) }}</Badge>
                  <span class="text-[13px] font-normal text-muted-foreground">{{ t('backupDestinations.keeps', { n: d.keep }) }}</span>
                </p>
                <p v-if="place(d)" class="font-mono text-[13px] break-all text-muted-foreground">{{ place(d) }}</p>
                <p class="flex items-center gap-1.5 text-[13px] text-muted-foreground">
                  <CircleCheck v-if="d.last_success_at" class="size-3.5 shrink-0 text-success" aria-hidden="true" />
                  {{ d.last_success_at ? t('backupDestinations.lastSuccess', { when: fmt.relative(d.last_success_at) }) : t('backupDestinations.never') }}
                </p>
                <p v-if="d.last_error_at" class="flex items-start gap-1.5 text-[13px] text-destructive" :title="d.last_error">
                  <TriangleAlert class="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
                  {{ t('backupDestinations.lastError', { when: fmt.relative(d.last_error_at), error: reason(d.last_error_code) }) }}
                </p>
              </div>
            </div>
            <div v-if="canWrite" class="flex flex-wrap gap-1">
              <Button variant="ghost" size="sm" class="h-10 md:h-8" :disabled="testing.includes(d.id)" :aria-label="t('backupDestinations.testFor', { name: d.name })" @click="test(d)">
                <LoaderCircle v-if="testing.includes(d.id)" class="animate-spin" /><PlugZap v-else /> {{ t('backupDestinations.test') }}
              </Button>
              <Button variant="ghost" size="sm" class="h-10 md:h-8" :aria-label="t('backupDestinations.editFor', { name: d.name })" @click="openDialog(d)">
                <Pencil /> {{ t('backupDestinations.edit') }}
              </Button>
              <Button
                variant="ghost"
                size="sm"
                class="h-10 text-destructive hover:text-destructive md:h-8"
                :aria-label="t('backupDestinations.removeFor', { name: d.name })"
                @click="remove(d)"
              >
                <Trash2 /> {{ t('backupDestinations.remove') }}
              </Button>
            </div>
          </li>
        </ul>
        <p v-if="list.length >= limit" class="text-[13px] text-muted-foreground">{{ t('backupDestinations.full', { n: limit }) }}</p>
        <div class="flex gap-2 rounded-lg border border-warning/40 bg-warning/10 p-3 text-sm">
          <KeyRound class="mt-0.5 size-4 shrink-0 text-warning-foreground dark:text-warning" aria-hidden="true" />
          <p class="min-w-0">
            <i18n-t keypath="backupDestinations.key" scope="global">
              <template #path><code class="font-mono text-[13px] break-all">/opt/bitstream/data/control/master.key</code></template>
            </i18n-t>
            {{ ' ' }}
            <a v-if="docs" :href="docs" target="_blank" rel="noopener" class="underline underline-offset-4">{{ t('backupDestinations.keyDocs') }}</a>
          </p>
        </div>
      </template>
    </CardContent>
  </Card>
  <DestinationDialog v-model:open="dialog" :destination="editing" @saved="saved" />
</template>
