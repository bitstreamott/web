<script setup lang="ts">
import { Activity, Ellipsis, Puzzle, Settings2, ShieldAlert, ShieldCheck, Trash2, Upload } from '@lucide/vue'
import { useMutation, useQuery, useQueryClient } from '@tanstack/vue-query'
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { toast } from 'vue-sonner'
import { errorMessage } from '@/api/errors'
import { modulesApi } from '@/api/modules'
import type { Module } from '@/api/types'
import EmptyState from '@/components/common/EmptyState.vue'
import PageHeader from '@/components/common/PageHeader.vue'
import QueryError from '@/components/common/QueryError.vue'
import ResponsiveDialog from '@/components/common/ResponsiveDialog.vue'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Checkbox } from '@/components/ui/checkbox'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { Skeleton } from '@/components/ui/skeleton'
import { Switch } from '@/components/ui/switch'
import { modText, reloadModules } from '@/modules/sdk'
import HealthDialog from './HealthDialog.vue'
import InstallDialog from './InstallDialog.vue'
import SettingsDialog from './SettingsDialog.vue'
import SystemCard from './SystemCard.vue'

const { t } = useI18n()
const qc = useQueryClient()

const list = useQuery({ queryKey: ['modules', 'list'], queryFn: modulesApi.list, refetchInterval: 10_000, meta: { silent: true } })
const mods = computed(() => list.data.value?.data ?? [])

/** Something that changes what the panel shows: refresh the list and reload module screens now. */
async function changed() {
  await qc.invalidateQueries({ queryKey: ['modules'] })
  await reloadModules()
}

const stateVariant: Record<Module['state'], 'default' | 'secondary' | 'destructive' | 'outline'> = {
  running: 'default',
  starting: 'secondary',
  stopped: 'outline',
  crashed: 'destructive',
  disabled: 'outline',
  safe_mode: 'secondary',
}
const name = (m: Module) => modText(m.id, m.name)

const toggle = useMutation({
  mutationFn: (m: Module) => (m.enabled ? modulesApi.disable(m.id) : modulesApi.enable(m.id)),
  meta: { silent: true },
  onSuccess: async (m) => {
    toast.success(t(m.enabled ? 'modules.toast.enabled' : 'modules.toast.disabled', { name: name(m) }))
    await changed()
  },
  onError: (e) => toast.error(errorMessage(e)),
})

// Install: pick a .zip, then the review dialog inspects it.
const fileInput = ref<HTMLInputElement | null>(null)
const file = ref<File | null>(null)
function picked(e: Event) {
  const input = e.target as HTMLInputElement
  file.value = input.files?.[0] ?? null
  input.value = ''
}
async function installed() {
  file.value = null
  await changed()
}

const settingsOf = ref<Module | null>(null)
const healthOf = ref<Module | null>(null)
async function settingsSaved() {
  settingsOf.value = null
  await changed()
}

const removing = ref<Module | null>(null)
const keepData = ref(false)
const removeOpen = computed({ get: () => removing.value !== null, set: (v) => !v && (removing.value = null) })
function askRemove(m: Module) {
  keepData.value = false
  removing.value = m
}
const remove = useMutation({
  mutationFn: (m: Module) => modulesApi.uninstall(m.id, keepData.value),
  meta: { silent: true },
  onSuccess: async (_r, m) => {
    toast.success(t('modules.toast.uninstalled', { name: name(m) }))
    removing.value = null
    await changed()
  },
  onError: (e) => toast.error(errorMessage(e)),
})
</script>

<template>
  <PageHeader :title="t('modules.title')" :description="t('modules.subtitle')">
    <template #actions>
      <input ref="fileInput" type="file" accept=".zip,application/zip" class="sr-only" tabindex="-1" aria-hidden="true" @change="picked" />
      <Button class="h-10 md:h-8" @click="fileInput?.click()"><Upload /> {{ t('modules.install') }}</Button>
    </template>
  </PageHeader>

  <div class="flex flex-col gap-4">
    <p v-if="list.data.value?.safe_mode" class="flex gap-2 rounded-lg border border-warning/40 bg-warning/10 p-3 text-sm font-medium" role="status">
      <ShieldAlert class="mt-0.5 size-4 shrink-0" aria-hidden="true" /> {{ t('modules.safeBanner') }}
    </p>

    <QueryError v-if="list.error.value && !list.data.value" :error="list.error.value" @retry="list.refetch()" />
    <div v-else-if="list.isPending.value" class="grid gap-3"><Skeleton v-for="i in 2" :key="i" class="h-24" /></div>
    <EmptyState v-else-if="!mods.length" :icon="Puzzle" :title="t('modules.empty')" :description="t('modules.emptyBody')">
      <Button @click="fileInput?.click()"><Upload /> {{ t('modules.install') }}</Button>
    </EmptyState>
    <ul v-else class="grid gap-3">
      <li v-for="m in mods" :key="m.id">
        <Card>
          <CardContent class="flex flex-col gap-3 sm:flex-row sm:items-start">
            <div class="min-w-0 flex-1">
              <div class="flex flex-wrap items-center gap-2">
                <h2 class="font-semibold">{{ name(m) }}</h2>
                <Badge :variant="stateVariant[m.state]">{{ t(`modules.state.${m.state}`) }}</Badge>
                <span class="text-xs text-muted-foreground">{{ t('modules.version', { version: m.version }) }} · {{ t('modules.by', { author: m.author }) }}</span>
              </div>
              <p v-if="m.description" class="mt-1 text-sm text-muted-foreground">{{ modText(m.id, m.description) }}</p>
              <p class="mt-1 flex items-center gap-1.5 text-xs text-muted-foreground">
                <template v-if="m.signed"><ShieldCheck class="size-3.5 text-success" aria-hidden="true" /> {{ t('modules.signedBy', { name: m.publisher ?? '' }) }}</template>
                <template v-else><ShieldAlert class="size-3.5 text-destructive" aria-hidden="true" /> {{ t('modules.unsigned') }}</template>
              </p>
              <p v-if="m.disabled_reason" class="mt-2 text-sm font-medium text-destructive">
                {{ $te(`modules.reason.${m.disabled_reason}`) ? t(`modules.reason.${m.disabled_reason}`) : m.disabled_reason }}
              </p>
              <p v-if="m.last_error" class="mt-1 font-mono text-xs break-all text-destructive">{{ m.last_error }}</p>
            </div>
            <div class="flex items-center gap-2">
              <label class="flex items-center gap-2 text-sm">
                <Switch
                  :model-value="m.enabled"
                  :disabled="toggle.isPending.value"
                  :aria-label="t('modules.enable', { name: name(m) })"
                  @update:model-value="toggle.mutate(m)"
                />
                <span aria-hidden="true">{{ t('modules.enabled') }}</span>
              </label>
              <Button variant="outline" size="sm" @click="settingsOf = m"><Settings2 /> {{ t('modules.settings') }}</Button>
              <DropdownMenu>
                <DropdownMenuTrigger as-child>
                  <Button variant="outline" size="icon" class="size-10 md:size-8" :aria-label="t('modules.more', { name: name(m) })"><Ellipsis /></Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" class="w-52">
                  <DropdownMenuItem @select="healthOf = m"><Activity /> {{ t('modules.health') }}</DropdownMenuItem>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem class="text-destructive" @select="askRemove(m)"><Trash2 /> {{ t('modules.uninstall') }}</DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
          </CardContent>
        </Card>
      </li>
    </ul>

    <SystemCard @changed="changed" />
  </div>

  <InstallDialog :file="file" @close="file = null" @installed="installed" />
  <SettingsDialog :module="settingsOf" @close="settingsOf = null" @saved="settingsSaved" />
  <HealthDialog :module="healthOf" @close="healthOf = null" />

  <ResponsiveDialog v-model:open="removeOpen" role="alertdialog" :title="removing ? t('modules.remove.title', { name: name(removing) }) : ''" :description="t('modules.remove.body')">
    <label class="flex items-center gap-2 text-sm"><Checkbox v-model="keepData" /> {{ t('modules.remove.keep') }}</label>
    <template #footer>
      <Button variant="outline" size="lg" @click="removing = null">{{ t('common.cancel') }}</Button>
      <Button variant="destructive" size="lg" :disabled="remove.isPending.value" @click="removing && remove.mutate(removing)"><Trash2 /> {{ t('modules.remove.confirm') }}</Button>
    </template>
  </ResponsiveDialog>
</template>
