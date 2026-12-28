<script setup lang="ts">
import { Activity, CalendarClock, Ellipsis, Puzzle, Server, Settings2, ShieldAlert, Trash2 } from '@lucide/vue'
import { useMutation, useQuery, useQueryClient } from '@tanstack/vue-query'
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { toast } from 'vue-sonner'
import { errorMessage } from '@/api/errors'
import { modulesApi, storeApi } from '@/api/modules'
import type { Module } from '@/api/types'
import EmptyState from '@/components/common/EmptyState.vue'
import PageHeader from '@/components/common/PageHeader.vue'
import QueryError from '@/components/common/QueryError.vue'
import ResponsiveDialog from '@/components/common/ResponsiveDialog.vue'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Checkbox } from '@/components/ui/checkbox'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Skeleton } from '@/components/ui/skeleton'
import { Switch } from '@/components/ui/switch'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { modText, reloadModules } from '@/modules/sdk'
import HealthDialog from './HealthDialog.vue'
import InstallDialog from './InstallDialog.vue'
import ServersDialog from './ServersDialog.vue'
import SettingsDialog from './SettingsDialog.vue'
import StoreTab from './StoreTab.vue'
import SystemCard from './SystemCard.vue'
import { packageError, packageList } from './words'

const { t, d, locale } = useI18n()
const qc = useQueryClient()

const list = useQuery({
  queryKey: ['modules', 'list'],
  queryFn: modulesApi.list,
  refetchInterval: 10_000,
  meta: { silent: true },
})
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
  onError: (e) => {
    toast.error(errorMessage(e), { description: packageError(e) })
    void changed()
  },
})

const tab = ref('store')
/** Installed plugins whose time ends within 7 days, or ended and still work for the 7 extra days. */
const store = useQuery({ queryKey: ['modules', 'store'], queryFn: storeApi.list, meta: { silent: true } })
const ending = computed(() =>
  (store.data.value?.plugins ?? []).flatMap((p) => {
    const at = p.installed_version && p.grant.ok && p.grant.ends_at ? new Date(p.grant.ends_at) : null
    if (!at || at.getTime() - Date.now() > 7 * 86_400_000) return []
    return [{ id: p.id, key: at.getTime() < Date.now() ? 'modules.store.ended' : 'modules.store.ending', name: (p.texts[locale.value] ?? p.texts.en!).name, date: d(at) }]
  }),
)
const installing = ref<string | null>(null)
async function installed() {
  installing.value = null
  await changed()
}

const settingsOf = ref<Module | null>(null)
const healthOf = ref<Module | null>(null)
const serversOf = ref<Module | null>(null)
async function serversSaved() {
  serversOf.value = null
  await changed()
}
const serversText = (m: Module) =>
  m.nodes.length ? m.nodes.map((n) => (n.state === 'ready' ? n.name : `${n.name} (${t(`modules.servers.state.${n.state}`)})`)).join(', ') : t('modules.servers.nowhere')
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
    toast.success(
      t('modules.toast.uninstalled', { name: name(m) }),
      m.python_packages.length ? { description: t('modules.toast.packagesRemoved', { list: packageList(m) }) } : undefined,
    )
    removing.value = null
    await changed()
  },
  onError: (e) => {
    toast.error(errorMessage(e))
    void changed() // stopped, with the reason on its card
  },
})
</script>

<template>
  <PageHeader :title="t('modules.title')" :description="t('modules.subtitle')" />

  <div class="flex flex-col gap-4">
    <p
      v-if="list.data.value?.safe_mode"
      class="flex gap-2 rounded-lg border border-warning/40 bg-warning/10 p-3 text-sm font-medium"
      role="status"
    >
      <ShieldAlert class="mt-0.5 size-4 shrink-0" aria-hidden="true" /> {{ t('modules.safeBanner') }}
    </p>

    <p v-for="e in ending" :key="e.id" class="flex gap-2 rounded-lg border border-warning/40 bg-warning/10 p-3 text-sm" role="status">
      <CalendarClock class="mt-0.5 size-4 shrink-0" aria-hidden="true" /> {{ t(e.key, { name: e.name, date: e.date }) }}
    </p>

    <Tabs v-model="tab" class="gap-4">
      <TabsList class="h-10 w-full sm:w-auto sm:self-start">
        <TabsTrigger value="store" class="px-3">{{ t('modules.tab.store') }}</TabsTrigger>
        <TabsTrigger value="installed" class="px-3">{{ t('modules.tab.installed') }}</TabsTrigger>
      </TabsList>
      <TabsContent value="store" class="flex flex-col gap-4"
        ><StoreTab @install="installing = $event" @changed="changed"
      /></TabsContent>
      <TabsContent value="installed" class="flex flex-col gap-4">
        <QueryError v-if="list.error.value && !list.data.value" :error="list.error.value" @retry="list.refetch()" />
        <div v-else-if="list.isPending.value" class="grid gap-3"><Skeleton v-for="i in 2" :key="i" class="h-24" /></div>
        <EmptyState
          v-else-if="!mods.length"
          :icon="Puzzle"
          :title="t('modules.empty')"
          :description="t('modules.emptyBody')"
        >
          <Button @click="tab = 'store'">{{ t('modules.openStore') }}</Button>
        </EmptyState>
        <ul v-else class="grid gap-3">
          <li v-for="m in mods" :key="m.id">
            <Card>
              <CardContent class="flex flex-col gap-3 sm:flex-row sm:items-start">
                <div class="min-w-0 flex-1">
                  <div class="flex flex-wrap items-center gap-2">
                    <h2 class="font-semibold">{{ name(m) }}</h2>
                    <Badge :variant="stateVariant[m.state]">{{ t(`modules.state.${m.state}`) }}</Badge>
                    <span class="text-xs text-muted-foreground"
                      >{{ t('modules.version', { version: m.version }) }} ·
                      {{ t('modules.by', { author: m.author }) }}</span
                    >
                  </div>
                  <p v-if="m.description" class="mt-1 text-sm text-muted-foreground">
                    {{ modText(m.id, m.description) }}
                  </p>
                  <p v-if="m.has_servers" :class="['mt-1 text-sm', m.nodes.length ? 'text-muted-foreground' : 'font-medium text-destructive']">
                    {{ t('modules.servers.on', { list: serversText(m) }) }}
                  </p>
                  <p v-if="m.disabled_reason" class="mt-2 text-sm font-medium text-destructive">
                    {{
                      $te(`modules.reason.${m.disabled_reason}`)
                        ? t(`modules.reason.${m.disabled_reason}`)
                        : m.disabled_reason
                    }}
                  </p>
                  <p v-if="m.last_error" class="mt-1 font-mono text-xs break-all text-destructive">
                    {{ m.last_error }}
                  </p>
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
                  <Button variant="outline" size="sm" @click="settingsOf = m"
                    ><Settings2 /> {{ t('modules.settings') }}</Button
                  >
                  <DropdownMenu>
                    <DropdownMenuTrigger as-child>
                      <Button
                        variant="outline"
                        size="icon"
                        class="size-10 md:size-8"
                        :aria-label="t('modules.more', { name: name(m) })"
                        ><Ellipsis
                      /></Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end" class="w-52">
                      <DropdownMenuItem @select="healthOf = m"><Activity /> {{ t('modules.health') }}</DropdownMenuItem>
                      <DropdownMenuItem v-if="m.has_servers" @select="serversOf = m"><Server /> {{ t('modules.servers.menu') }}</DropdownMenuItem>
                      <DropdownMenuSeparator />
                      <DropdownMenuItem class="text-destructive" @select="askRemove(m)"
                        ><Trash2 /> {{ t('modules.uninstall') }}</DropdownMenuItem
                      >
                    </DropdownMenuContent>
                  </DropdownMenu>
                </div>
              </CardContent>
            </Card>
          </li>
        </ul>

        <SystemCard @changed="changed" />
      </TabsContent>
    </Tabs>
  </div>

  <InstallDialog :plugin="installing" @close="installing = null" @installed="installed" />
  <SettingsDialog :module="settingsOf" @close="settingsOf = null" @saved="settingsSaved" />
  <ServersDialog :module="serversOf" @close="serversOf = null" @saved="serversSaved" />
  <HealthDialog :module="healthOf" @close="healthOf = null" />

  <ResponsiveDialog
    v-model:open="removeOpen"
    role="alertdialog"
    :title="removing ? t('modules.remove.title', { name: name(removing) }) : ''"
    :description="t('modules.remove.body')"
  >
    <p v-if="removing?.python_packages.length" class="text-sm">
      {{ t('modules.remove.packages') }}
      <span class="font-mono text-xs break-words">{{ packageList(removing) }}</span>
    </p>
    <label class="flex items-center gap-2 text-sm"
      ><Checkbox v-model="keepData" /> {{ t('modules.remove.keep') }}</label
    >
    <template #footer>
      <Button variant="outline" size="lg" @click="removing = null">{{ t('common.cancel') }}</Button>
      <Button
        variant="destructive"
        size="lg"
        :disabled="remove.isPending.value"
        @click="removing && remove.mutate(removing)"
        ><Trash2 /> {{ t('modules.remove.confirm') }}</Button
      >
    </template>
  </ResponsiveDialog>
</template>
