<script setup lang="ts">
import { Ban, CircleCheck, CircleOff, Dices, Ellipsis, MessageCircle, RotateCw, Save, Trash2, Unplug } from '@lucide/vue'
import { useMutation, useQuery, useQueryClient } from '@tanstack/vue-query'
import { useForm } from 'vee-validate'
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { RouterLink, useRoute, useRouter } from 'vue-router'
import { toast } from 'vue-sonner'
import { ApiError } from '@/api/client'
import { toastError } from '@/api/errors'
import { connectionsApi, linesApi, packagesApi } from '@/api/ops'
import type { Line } from '@/api/types'
import EmptyState from '@/components/common/EmptyState.vue'
import PageHeader from '@/components/common/PageHeader.vue'
import QueryError from '@/components/common/QueryError.vue'
import StatusBadge from '@/components/common/StatusBadge.vue'
import FormInput from '@/components/form/FormInput.vue'
import FormSelect from '@/components/form/FormSelect.vue'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Skeleton } from '@/components/ui/skeleton'
import { confirm } from '@/composables/useConfirm'
import { useFormat } from '@/composables/useFormat'
import { lineStatus, maskIp, randomPassword } from '@/lib/ops'
import CountryFlag from '@/components/common/CountryFlag.vue'
import { useHideIps } from '@/composables/useHideIps'
import { zodForm } from '@/lib/zod-form'
import ModuleFormFields from '@/modules/ModuleFormFields.vue'
import { useAuthStore } from '@/stores/auth'
import AccessDialog from './AccessDialog.vue'
import LineAdvancedFields from './LineAdvancedFields.vue'
import { advancedPayload, lineSchema, serverFieldErrors, toFormValues } from './lineForm'
import RenewDialog from './RenewDialog.vue'
import LoadingRegion from '@/components/common/skeletons/LoadingRegion.vue'

const { t } = useI18n()
const fmt = useFormat()
const hideIps = useHideIps()
const auth = useAuthStore()
const route = useRoute()
const router = useRouter()
const qc = useQueryClient()
const admin = computed(() => auth.role === 'admin')
const id = computed(() => Number(route.params.id))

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
watch(
  () => line.data.value,
  (l) => {
    if (!l) return
    resetForm({ values: toFormValues(l) })
  },
  { immediate: true },
)

const save = useMutation({
  mutationFn: (body: Parameters<typeof linesApi.update>[1]) => linesApi.update(id.value, body),
  meta: { silent: true },
  onSuccess: (l) => {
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
const notFound = computed(() => line.error.value instanceof ApiError && [403, 404].includes(line.error.value.status))
</script>

<template>
  <!-- Someone else's line (403) or a deleted one (404): say so instead of a raw error. -->
  <EmptyState v-if="notFound" :icon="CircleOff" :title="t('ops.lines.notFound')" :description="t('ops.lines.notFoundBody')">
    <Button variant="outline" as-child><RouterLink to="/lines">{{ t('ops.lines.backToList') }}</RouterLink></Button>
  </EmptyState>
  <QueryError v-else-if="line.error.value" :error="line.error.value" @retry="line.refetch()" />
  <template v-else>
    <PageHeader :title="line.data.value?.username ?? ''" :loading="!line.data.value">
      <template #meta>
        <div v-if="line.data.value" class="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted-foreground">
          <StatusBadge :status="lineStatus(line.data.value)" size="sm" />
          <span>{{ line.data.value.exp_date ? t('ops.lines.expiresOn', { date: fmt.dateTime(line.data.value.exp_date) }) : t('ops.lines.noExpiry') }}</span>
          <span class="tabular">{{ t('ops.lines.screensUsed', { used: line.data.value.active_connections, max: line.data.value.max_connections ?? 1 }) }}</span>
          <span v-if="admin">{{ t('ops.lines.ownedBy', { name: line.data.value.owner.username }) }}</span>
        </div>
        <Skeleton v-else class="mt-2 h-5 w-80 max-w-full" />
      </template>
      <template #actions>
        <Button variant="outline" class="h-10 md:h-8" :disabled="!line.data.value" @click="renewOpen = true"><RotateCw /> {{ t('ops.lines.renew') }}</Button>
        <Button class="h-10 md:h-8" :disabled="!line.data.value" @click="accessOpen = true"><MessageCircle /> {{ t('ops.lines.sendAccess') }}</Button>
        <DropdownMenu>
          <DropdownMenuTrigger as-child>
            <Button variant="outline" size="icon" class="size-10 md:size-8" :aria-label="t('common.more')"><Ellipsis /></Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent v-if="line.data.value" align="end" class="w-52">
            <DropdownMenuItem :disabled="!line.data.value.active_connections" @select="killAll.mutate()"><Unplug /> {{ t('ops.lines.kill') }}</DropdownMenuItem>
            <DropdownMenuItem v-if="line.data.value.enabled" @select="setState.mutate('disable')"><CircleOff /> {{ t('ops.lines.disable') }}</DropdownMenuItem>
            <DropdownMenuItem v-else @select="setState.mutate('enable')"><CircleCheck /> {{ t('ops.lines.enable') }}</DropdownMenuItem>
            <template v-if="admin">
              <DropdownMenuItem v-if="line.data.value.banned" @select="setState.mutate('unban')"><CircleCheck /> {{ t('ops.lines.unban') }}</DropdownMenuItem>
              <DropdownMenuItem v-else @select="setState.mutate('ban')"><Ban /> {{ t('ops.lines.ban') }}</DropdownMenuItem>
            </template>
            <DropdownMenuSeparator />
            <DropdownMenuItem class="text-destructive" @select="askDelete"><Trash2 /> {{ t('common.delete') }}</DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </template>
    </PageHeader>

    <div class="grid gap-4 xl:grid-cols-[minmax(0,1fr)_360px]">
      <form class="flex flex-col gap-4" novalidate @submit.prevent="onSubmit">
        <Card>
          <CardHeader>
            <CardTitle>{{ t('ops.lines.loginTitle') }}</CardTitle>
            <CardDescription>{{ t('ops.lines.loginHint') }}</CardDescription>
          </CardHeader>
          <CardContent v-if="line.data.value" class="grid gap-4 sm:grid-cols-2">
            <FormInput name="username" plain autocomplete="off" :label="t('ops.access.username')" />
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
            <FormInput name="client_name" autocomplete="off" :label="t('ops.lines.clientName')" :description="t('ops.lines.clientNameHint')" />
            <FormInput name="client_phone" type="tel" inputmode="tel" autocomplete="off" :label="t('ops.lines.clientPhone')" :description="t('ops.lines.clientPhoneHint', { cc: auth.user?.phone_country_code || '55' })" />
            <FormInput name="reseller_notes" :label="t('ops.lines.clientNote')" :description="t('ops.lines.clientNoteHint')" />
          </CardContent>
          <LoadingRegion v-else class="grid gap-4 px-4 sm:grid-cols-2">
            <div v-for="i in 6" :key="i" class="flex flex-col gap-1.5"><Skeleton class="h-5 w-28" /><Skeleton class="h-11 rounded-lg md:h-9" /></div>
          </LoadingRegion>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>{{ t('ops.lines.accessRules') }}</CardTitle>
            <CardDescription>{{ t('ops.lines.accessRulesHint') }}</CardDescription>
          </CardHeader>
          <CardContent><LineAdvancedFields show-expiry /></CardContent>
        </Card>

        <ModuleFormFields ref="modFields" form="line" :entity-id="id" />

        <div :class="admin ? 'bottom-2' : 'bottom-[calc(60px+env(safe-area-inset-bottom))]'" class="sticky z-10 flex justify-end gap-2 rounded-xl border bg-background/95 p-3 backdrop-blur md:bottom-4">
          <Button type="button" variant="outline" size="lg" :disabled="!meta.dirty" @click="line.data.value && resetForm({ values: toFormValues(line.data.value) })">{{ t('common.cancel') }}</Button>
          <Button type="submit" size="lg" :disabled="save.isPending.value"><Save /> {{ t('ops.common.saveChanges') }}</Button>
        </div>
      </form>

      <Card class="self-start">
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
    </div>

    <AccessDialog v-model:open="accessOpen" :line="line.data.value ?? null" />
    <RenewDialog v-model:open="renewOpen" :line="line.data.value ?? null" />
  </template>
</template>
