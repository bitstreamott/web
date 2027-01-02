<script setup lang="ts">
import { Ban, ChartColumn, CircleCheck, CircleOff, Dices, Download, Ellipsis, MessageCircle, RotateCw, ScrollText, Trash2, Unplug } from '@lucide/vue'
import { useMutation, useQuery, useQueryClient } from '@tanstack/vue-query'
import { useForm } from 'vee-validate'
import { computed, defineAsyncComponent, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { RouterLink, useRoute, useRouter } from 'vue-router'
import { toast } from 'vue-sonner'
import { ApiError } from '@/api/client'
import { toastError } from '@/api/errors'
import { connectionsApi, linesApi, packagesApi } from '@/api/ops'
import type { Line } from '@/api/types'
import EmptyState from '@/components/common/EmptyState.vue'
import QueryError from '@/components/common/QueryError.vue'
import StatusBadge from '@/components/common/StatusBadge.vue'
import FormInput from '@/components/form/FormInput.vue'
import FormSelect from '@/components/form/FormSelect.vue'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { useServerForm } from '@/composables/useServerForm'
import EditorSection from '@/pages/content/shared/EditorSection.vue'
import EditorShell from '@/pages/content/shared/EditorShell.vue'
import { useEditorGuard } from '@/pages/content/shared/lib'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { confirm } from '@/composables/useConfirm'
import { useFormat } from '@/composables/useFormat'
import { lineStatus, maskIp, randomLogin, randomPassword } from '@/lib/ops'
import CountryFlag from '@/components/common/CountryFlag.vue'
import { useHideIps } from '@/composables/useHideIps'
import { zodForm } from '@/lib/zod-form'
import ModuleFormFields from '@/modules/ModuleFormFields.vue'
import { useAuthStore } from '@/stores/auth'
import AccessDialog from './AccessDialog.vue'
import PlaylistDialog from './PlaylistDialog.vue'
import LineAdvancedFields from './LineAdvancedFields.vue'
import { advancedPayload, lineSchema, serverFieldErrors, toFormValues } from './lineForm'
import RenewDialog from './RenewDialog.vue'

const LineUsage = defineAsyncComponent(() => import('./LineUsage.vue'))
const LogsPage = defineAsyncComponent(() => import('@/pages/logs/LogsPage.vue'))

const { t } = useI18n()
const fmt = useFormat()
const hideIps = useHideIps()
const auth = useAuthStore()
const route = useRoute()
const router = useRouter()
const qc = useQueryClient()
const admin = computed(() => auth.role === 'admin')
const canLogs = computed(() => ['connections:read', 'stats:read', 'logs:read', 'audit:read'].some((p) => auth.can(p)))
const id = computed(() => Number(route.params.id))
/** "usage" and "logs" take the place of the form. ?tab=logs opens the page there. */
const panel = ref(route.query.tab === 'usage' || (canLogs.value && route.query.tab === 'logs') ? String(route.query.tab) : '')

const line = useQuery({ queryKey: computed(() => ['lines', 'one', id.value]), queryFn: () => linesApi.get(id.value), meta: { silent: true } })
const conns = useQuery({
  queryKey: computed(() => ['lines', 'one', id.value, 'connections']),
  queryFn: () => linesApi.connections(id.value),
  refetchInterval: 10_000,
  meta: { silent: true },
})
const packages = useQuery({ queryKey: ['packages', 'all'], queryFn: () => packagesApi.list({ per_page: 200 }).then((r) => r.data), staleTime: 60_000, meta: { silent: true } })
const packageOptions = computed(() => [
  { value: 'none', label: t('ops.common.none') },
  ...(packages.data.value ?? []).map((p) => ({ value: String(p.id), label: p.name })),
])

const currentPackage = computed(() => packages.data.value?.find((p) => p.id === line.data.value?.package_id)?.name)

const { handleSubmit, resetForm, setFieldValue, setErrors, isFieldDirty, meta } = useForm({ validationSchema: zodForm(lineSchema) })
useServerForm(() => line.data.value, () => meta.value.dirty, (l) => resetForm({ values: toFormValues(l) }), () => id.value)

const save = useMutation({
  mutationFn: (body: Parameters<typeof linesApi.update>[1]) => linesApi.update(id.value, body),
  meta: { silent: true },
  onSuccess: (l) => {
    resetForm({ values: toFormValues(l) })
    qc.setQueryData(['lines', 'one', id.value], l)
    void qc.invalidateQueries({ queryKey: ['lines'] })
    toast.success(t('ops.lines.toast.saved', { name: l.username ?? '' }))
  },
})
const onSubmit = handleSubmit(async (v) => {
  const body = advancedPayload(v, isFieldDirty, admin.value)
  if (isFieldDirty('username')) body.username = v.username
  if (isFieldDirty('password')) body.password = v.password
  try {
    await save.mutateAsync(body)
    await modFields.value?.save(id.value)
  } catch (e) {
    const fields = serverFieldErrors(e)
    if (fields) setErrors(fields)
    else toastError(e)
  }
})

const modFields = ref<{ save: (id: number) => Promise<void> } | null>(null)
const accessOpen = ref(false)
const playlistOpen = ref(false)
const renewOpen = ref(false)
const refresh = (l?: Line) => {
  if (l) qc.setQueryData(['lines', 'one', id.value], l)
  void qc.invalidateQueries({ queryKey: ['lines'] })
}
const setState = useMutation({
  mutationFn: (action: 'enable' | 'disable' | 'ban' | 'unban') => linesApi.setState(id.value, action),
  onSuccess: (l, action) => {
    refresh(l)
    const back = action === 'disable' ? 'enable' : action === 'ban' ? 'unban' : undefined
    toast.success(t(`ops.lines.toast.${action}`, { name: l.username ?? '' }), back ? { action: { label: t('ops.lines.undo'), onClick: () => setState.mutate(back) } } : undefined)
  },
})
const retryLive = useMutation({
  mutationFn: () => linesApi.update(id.value, { live_format: line.data.value?.live_format }),
  onSuccess: (l) => {
    refresh(l)
    toast.success(t('ops.lines.live.retried'))
  },
})
const killAll = useMutation({
  mutationFn: () => linesApi.kill(id.value),
  onSuccess: (r) => {
    refresh()
    toast.success(t('ops.lines.toast.killed', { name: line.data.value?.username ?? '', count: r.killed }, r.killed))
  },
})
const killOne = useMutation({
  mutationFn: (sessionId: string) => connectionsApi.kill(sessionId),
  onSuccess: () => {
    void conns.refetch()
    toast.success(t('ops.lines.toast.connectionClosed'))
  },
})
const remove = useMutation({
  mutationFn: () => linesApi.remove(id.value),
  onSuccess: () => {
    toast.success(t('ops.lines.toast.deleted', { name: line.data.value?.username ?? '' }))
    void qc.invalidateQueries({ queryKey: ['lines'] })
    void router.push('/lines')
  },
})
async function askDelete() {
  const name = line.data.value?.username ?? ''
  if (await confirm({ title: t('ops.lines.confirmDelete', { name }), description: t('ops.lines.confirmDeleteBody'), confirmText: t('common.delete'), destructive: true }))
    remove.mutate()
}
useEditorGuard(computed(() => meta.value.dirty), () => onSubmit())
const notFound = computed(() => line.error.value instanceof ApiError && [403, 404].includes(line.error.value.status))
</script>

<template>
  <!-- Someone else's line (403) or a deleted one (404): say so instead of a raw error. -->
  <EmptyState v-if="notFound" :icon="CircleOff" :title="t('ops.lines.notFound')" :description="t('ops.lines.notFoundBody')">
    <Button variant="outline" as-child><RouterLink to="/lines">{{ t('ops.lines.backToList') }}</RouterLink></Button>
  </EmptyState>
  <QueryError v-else-if="line.error.value" :error="line.error.value" @retry="line.refetch()" />
  <template v-else>
    <EditorShell
      v-model:panel="panel"
      :title="line.data.value?.username ?? ''"
      back-to="/lines"
      :back-label="t('ops.lines.backToList')"
      :sections="[
        { id: 'login', label: t('ops.lines.loginTitle') },
        { id: 'client', label: t('ops.lines.clientTitle') },
        { id: 'rules', label: t('ops.lines.accessRules') },
        { id: 'usage', label: t('usage.open'), panel: true },
        ...(canLogs ? [{ id: 'logs', label: t('logs.line.open'), panel: true }] : []),
      ]"
      :dirty="meta.dirty"
      :saving="save.isPending.value"
      :loading="!line.data.value"
      :save-label="t('ops.common.saveChanges')"
      :above-bottom-nav="!admin"
      @save="onSubmit"
    >
      <template #meta>
        <div v-if="line.data.value" class="hidden flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted-foreground lg:flex">
          <StatusBadge :status="lineStatus(line.data.value)" size="sm" />
          <span>{{ line.data.value.exp_date ? t('ops.lines.expiresOn', { date: fmt.dateTime(line.data.value.exp_date) }) : t('ops.lines.noExpiry') }}</span>
          <RouterLink v-if="line.data.value.connections_line" :to="`/lines/${line.data.value.connections_line.id}`" class="underline-offset-4 hover:underline">{{ t('ops.lines.countsIn', { name: line.data.value.connections_line.username }) }}</RouterLink>
          <span v-else class="tabular">{{ t('ops.lines.screensUsed', { used: line.data.value.active_connections, max: line.data.value.max_connections ?? 1 }) }}</span>
          <span v-if="admin">{{ t('ops.lines.ownedBy', { name: line.data.value.owner.username }) }}</span>
        </div>
      </template>
      <template #actions>
        <Button variant="outline" class="h-10 md:h-8" :disabled="!line.data.value" :aria-label="t('ops.lines.renew')" @click="renewOpen = true"><RotateCw /> <span class="hidden sm:inline">{{ t('ops.lines.renew') }}</span></Button>
        <!-- The side menu has it on wide screens. -->
        <Button :variant="panel === 'usage' ? 'default' : 'outline'" class="h-10 md:h-8 lg:hidden" :aria-label="t('usage.open')" :aria-pressed="panel === 'usage'" @click="panel = panel === 'usage' ? '' : 'usage'"><ChartColumn /> <span class="hidden sm:inline">{{ t('usage.open') }}</span></Button>
        <Button v-if="canLogs" :variant="panel === 'logs' ? 'default' : 'outline'" class="h-10 md:h-8 lg:hidden" :aria-label="t('logs.line.open')" :aria-pressed="panel === 'logs'" @click="panel = panel === 'logs' ? '' : 'logs'"><ScrollText /> <span class="hidden sm:inline">{{ t('logs.line.open') }}</span></Button>
        <template v-if="admin && line.data.value">
          <Button v-if="line.data.value.banned" variant="outline" class="h-10 md:h-8" :aria-label="t('ops.lines.unban')" @click="setState.mutate('unban')"><CircleCheck /> <span class="hidden sm:inline">{{ t('ops.lines.unban') }}</span></Button>
          <Button v-else variant="destructive" class="h-10 md:h-8" :aria-label="t('ops.lines.ban')" @click="setState.mutate('ban')"><Ban /> <span class="hidden sm:inline">{{ t('ops.lines.ban') }}</span></Button>
        </template>
        <Button class="h-10 md:h-8" :disabled="!line.data.value" :aria-label="t('ops.playlist.download')" @click="playlistOpen = true"><Download /> <span class="hidden sm:inline">{{ t('ops.playlist.download') }}</span></Button>
        <DropdownMenu>
          <DropdownMenuTrigger as-child>
            <Button variant="outline" size="icon" class="size-10 md:size-8" :aria-label="t('common.more')"><Ellipsis /></Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent v-if="line.data.value" align="end" class="w-52">
            <DropdownMenuItem @select="accessOpen = true"><MessageCircle /> {{ t('ops.lines.sendAccess') }}</DropdownMenuItem>
            <DropdownMenuItem :disabled="!line.data.value.active_connections" @select="killAll.mutate()"><Unplug /> {{ t('ops.lines.kill') }}</DropdownMenuItem>
            <DropdownMenuItem v-if="line.data.value.enabled" @select="setState.mutate('disable')"><CircleOff /> {{ t('ops.lines.disable') }}</DropdownMenuItem>
            <DropdownMenuItem v-else @select="setState.mutate('enable')"><CircleCheck /> {{ t('ops.lines.enable') }}</DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem class="text-destructive" @select="askDelete"><Trash2 /> {{ t('common.delete') }}</DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </template>

      <form class="flex flex-col gap-6" novalidate @submit.prevent="onSubmit">
        <EditorSection id="login" :title="t('ops.lines.loginTitle')" :description="t('ops.lines.loginHint')">
          <div class="grid gap-4 sm:grid-cols-2">
            <div class="flex flex-col gap-1">
              <FormInput name="username" plain autocomplete="off" :label="t('ops.access.username')" />
              <Button type="button" variant="ghost" size="sm" class="self-start" @click="setFieldValue('username', randomLogin())"><Dices /> {{ t('ops.lines.newUsername') }}</Button>
            </div>
            <div class="flex flex-col gap-1">
              <FormInput name="password" plain autocomplete="off" :label="t('ops.access.password')" />
              <Button type="button" variant="ghost" size="sm" class="self-start" @click="setFieldValue('password', randomPassword())"><Dices /> {{ t('ops.lines.newPassword') }}</Button>
            </div>
            <FormSelect v-if="admin" name="package_id" :label="t('ops.lines.package')" :options="packageOptions" />
            <!-- Resellers change the plan only by renewing with it (the server refuses package_id here). -->
            <div v-else class="flex flex-col gap-1.5">
              <span class="text-sm font-medium">{{ t('ops.lines.package') }}</span>
              <p class="flex h-9 items-center text-sm">{{ currentPackage ?? t('ops.common.none') }}</p>
              <p class="text-[13px] text-muted-foreground">
                {{ t('ops.lines.planChangeHint') }}
                <button type="button" class="font-medium text-primary underline-offset-4 hover:underline" @click="renewOpen = true">{{ t('ops.lines.changePlan') }}</button>
              </p>
            </div>
          </div>
        </EditorSection>

        <EditorSection id="client" :title="t('ops.lines.clientTitle')" :description="t('ops.lines.clientHint')">
          <div class="grid gap-4 sm:grid-cols-2">
            <FormInput name="client_name" autocomplete="off" :label="t('ops.lines.clientName')" :description="t('ops.lines.clientNameHint')" />
            <FormInput name="client_phone" type="tel" inputmode="tel" autocomplete="off" :label="t('ops.lines.clientPhone')" :description="t('ops.lines.clientPhoneHint', { cc: auth.user?.phone_country_code || '55' })" />
            <FormInput name="client_telegram" autocomplete="off" :label="t('ops.lines.clientTelegram')" :description="t('ops.lines.clientTelegramHint')" />
            <FormInput name="client_email" type="email" inputmode="email" autocomplete="off" :label="t('ops.lines.clientEmail')" :description="t('ops.lines.clientEmailHint')" />
            <FormInput name="reseller_notes" :label="t('ops.lines.clientNote')" :description="t('ops.lines.clientNoteHint')" />
          </div>
        </EditorSection>

        <EditorSection id="rules" :title="t('ops.lines.accessRules')" :description="t('ops.lines.accessRulesHint')">
          <LineAdvancedFields show-expiry :line="line.data.value" />
        </EditorSection>

        <ModuleFormFields ref="modFields" form="line" :entity-id="id" />
      </form>

      <template #panel><LineUsage v-if="panel === 'usage'" :id="id" /><LogsPage v-else /></template>

      <template #footer>
        <Button type="button" variant="outline" size="lg" :disabled="!meta.dirty" @click="line.data.value && resetForm({ values: toFormValues(line.data.value) })">{{ t('common.cancel') }}</Button>
      </template>

      <template #aside>
        <Card v-if="line.data.value?.live_players?.length">
          <CardHeader>
            <CardTitle>{{ t('ops.lines.live.players') }}</CardTitle>
            <CardDescription>{{ t('ops.lines.live.playersHint') }}</CardDescription>
          </CardHeader>
          <CardContent class="flex flex-col gap-3">
            <ul class="flex flex-col divide-y">
              <li v-for="p in line.data.value.live_players" :key="p.user_agent" class="py-2.5 text-sm">
                <p class="font-medium">{{ t(p.state === 'hls' ? 'ops.lines.live.onHls' : p.state === 'ts' ? 'ops.lines.live.onTs' : 'ops.lines.live.trying') }}</p>
                <p class="break-words text-xs text-muted-foreground">{{ p.user_agent }}</p>
                <p class="text-xs text-muted-foreground">{{ t('ops.lines.live.since', { when: fmt.dateTime(p.since) }) }}</p>
              </li>
            </ul>
            <Button type="button" variant="outline" size="sm" class="self-start" :disabled="retryLive.isPending.value" @click="retryLive.mutate()">{{ t('ops.lines.live.retry') }}</Button>
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>{{ t('ops.lines.watchingNow') }}</CardTitle>
            <CardDescription>{{ t('ops.lines.watchingHint') }}</CardDescription>
          </CardHeader>
          <CardContent>
            <QueryError v-if="conns.error.value" compact :error="conns.error.value" @retry="conns.refetch()" />
            <p v-else-if="conns.data.value && !conns.data.value.length" class="text-sm text-muted-foreground">{{ t('ops.lines.notWatching') }}</p>
            <ul v-else class="flex flex-col divide-y">
              <li v-for="c in conns.data.value ?? []" :key="c.session_id" class="flex items-center gap-3 py-2.5">
                <div class="min-w-0 flex-1 text-sm">
                  <p class="truncate font-medium">{{ c.content_name || `#${c.content_id}` }}</p>
                  <p class="truncate text-xs text-muted-foreground">
                    <CountryFlag :code="c.country_code" class="mr-1 align-[-3px]" />
                    <template v-if="c.ip">{{ hideIps ? maskIp(c.ip) : c.ip }} · </template><template v-if="c.isp">{{ c.isp }} · </template>{{ c.user_agent }} · {{ fmt.relative(c.started_at) }}
                  </p>
                </div>
                <Button variant="outline" size="sm" :aria-label="t('ops.lines.killOne', { name: c.content_name ?? '' })" @click="killOne.mutate(c.session_id)"><Unplug /></Button>
              </li>
            </ul>
          </CardContent>
        </Card>
      </template>
    </EditorShell>

    <AccessDialog v-model:open="accessOpen" :line="line.data.value ?? null" />
    <PlaylistDialog v-model:open="playlistOpen" :line="line.data.value ?? null" />
    <RenewDialog v-model:open="renewOpen" :line="line.data.value ?? null" />
  </template>
</template>
