<script setup lang="ts">
import { useMutation, useQuery } from '@tanstack/vue-query'
import { computed, reactive, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { importsApi } from '@/api/content'
import { toastError } from '@/api/errors'
import { groupsApi } from '@/api/ops'
import type { Job, PanelImportRequest } from '@/api/types'
import PageHeader from '@/components/common/PageHeader.vue'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'
import { useFormat } from '@/composables/useFormat'

/**
 * Migration from an XUI panel (POST /imports/panel). Today: resellers only.
 * "Simulate" runs everything and rolls back; "Migrate" writes. The database
 * password is sent once and never stored.
 */
const { t } = useI18n()
const fmt = useFormat()
const form = reactive({ host: '', port: '3306', database: 'xui', username: '', password: '', group: '', panelLogin: true })
const groups = useQuery({ queryKey: ['user-groups', 'all'], queryFn: () => groupsApi.list({ per_page: 200 }) })
const groupOptions = computed(() =>
  (groups.data.value?.data ?? []).filter((g) => g.role === 'reseller').map((g) => ({ value: String(g.id), label: g.name })),
)
const last = ref<Job | null>(null)

type UsersResult = {
  found: number
  created: number
  admins_skipped: number
  credits: number
  skipped: { username: string; reason: string }[]
}
const users = computed(() => (last.value?.result as { users?: UsersResult } | undefined)?.users)

const run = useMutation({
  mutationFn: (dry: boolean) => {
    const body: PanelImportRequest = {
      host: form.host.trim(),
      port: Number(form.port) || 3306,
      database: form.database.trim(),
      username: form.username.trim(),
      password: form.password,
      include: ['users'],
      keep_ids: false,
      dry_run: dry,
      panel_login: form.panelLogin,
    }
    if (form.group) body.group_id = Number(form.group)
    return importsApi.panel(body)
  },
  meta: { silent: true },
  onSuccess: (j) => (last.value = j),
  onError: toastError,
})
const ready = computed(() => form.host && form.database && form.username && form.password && !run.isPending.value)
</script>

<template>
  <PageHeader pinned :title="t('nav.xuiMigration')" :description="t('tools.xui.subtitle')" />
  <div class="grid gap-6 lg:grid-cols-2">
    <Card>
      <CardHeader>
        <CardTitle>{{ t('tools.xui.dbTitle') }}</CardTitle>
        <CardDescription>{{ t('tools.xui.dbHint') }}</CardDescription>
      </CardHeader>
      <CardContent class="grid gap-4 sm:grid-cols-2">
        <div class="grid gap-1.5">
          <Label for="xui-host">{{ t('tools.xui.host') }}</Label>
          <Input id="xui-host" v-model="form.host" placeholder="203.0.113.10" autocomplete="off" />
        </div>
        <div class="grid gap-1.5">
          <Label for="xui-port">{{ t('tools.xui.port') }}</Label>
          <Input id="xui-port" v-model="form.port" inputmode="numeric" />
        </div>
        <div class="grid gap-1.5 sm:col-span-2">
          <Label for="xui-db">{{ t('tools.xui.database') }}</Label>
          <Input id="xui-db" v-model="form.database" autocomplete="off" />
        </div>
        <div class="grid gap-1.5">
          <Label for="xui-user">{{ t('tools.xui.user') }}</Label>
          <Input id="xui-user" v-model="form.username" autocomplete="off" />
        </div>
        <div class="grid gap-1.5">
          <Label for="xui-pass">{{ t('tools.xui.password') }}</Label>
          <Input id="xui-pass" v-model="form.password" type="password" autocomplete="new-password" />
        </div>
        <div class="grid gap-1.5 sm:col-span-2">
          <Label for="xui-group">{{ t('tools.xui.group') }}</Label>
          <select id="xui-group" v-model="form.group" class="h-10 rounded-md border bg-background px-3 text-sm">
            <option value="">{{ t('tools.xui.groupDefault') }}</option>
            <option v-for="o in groupOptions" :key="o.value" :value="o.value">{{ o.label }}</option>
          </select>
          <p class="text-xs text-muted-foreground">{{ t('tools.xui.groupHint') }}</p>
        </div>
        <label class="flex items-start gap-3 sm:col-span-2">
          <Switch v-model="form.panelLogin" class="mt-0.5" />
          <span class="grid gap-0.5">
            <span class="text-sm font-medium">{{ t('tools.xui.panelLogin') }}</span>
            <span class="text-xs text-muted-foreground">{{ t('tools.xui.panelLoginHint') }}</span>
          </span>
        </label>
      </CardContent>
      <CardFooter class="flex flex-wrap gap-2">
        <Button variant="outline" :disabled="!ready" @click="run.mutate(true)">{{ t('tools.xui.simulate') }}</Button>
        <Button :disabled="!ready" @click="run.mutate(false)">{{ t('tools.xui.migrate') }}</Button>
      </CardFooter>
    </Card>

    <Card>
      <CardHeader>
        <CardTitle>{{ t('tools.xui.howTitle') }}</CardTitle>
      </CardHeader>
      <CardContent class="flex flex-col gap-2 text-sm text-muted-foreground">
        <p>{{ t('tools.xui.how1') }}</p>
        <p>{{ t('tools.xui.how2') }}</p>
        <p>{{ t('tools.xui.how3') }}</p>
      </CardContent>
    </Card>

    <Card v-if="last" class="lg:col-span-2" aria-live="polite">
      <CardHeader>
        <CardTitle>{{ last.dry_run ? t('tools.xui.resultDry') : t('tools.xui.result') }}</CardTitle>
        <CardDescription v-if="last.status === 'failed'" class="text-destructive">{{ last.error }}</CardDescription>
      </CardHeader>
      <CardContent v-if="users" class="flex flex-col gap-4">
        <div class="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div v-for="k in (['found', 'created', 'admins_skipped', 'credits'] as const)" :key="k" class="rounded-lg border p-3">
            <div class="text-xs text-muted-foreground">{{ t(`tools.xui.n.${k}`) }}</div>
            <div class="mt-1 font-mono text-xl tabular-nums">{{ fmt.number(users[k]) }}</div>
          </div>
        </div>
        <div v-if="users.skipped.length">
          <p class="mb-2 text-sm font-medium">{{ t('tools.xui.skipped', users.skipped.length) }}</p>
          <ul class="grid gap-1 text-sm sm:grid-cols-2">
            <li v-for="s in users.skipped" :key="s.username" class="flex justify-between gap-3 rounded-md bg-muted/50 px-3 py-1.5">
              <span class="truncate font-mono">{{ s.username }}</span>
              <span class="text-muted-foreground">{{ t(`tools.xui.reason.${s.reason}`) }}</span>
            </li>
          </ul>
        </div>
      </CardContent>
    </Card>
  </div>
</template>
