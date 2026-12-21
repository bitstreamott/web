<script setup lang="ts">
import { Plus, Trash2 } from '@lucide/vue'
import { useMutation, useQueryClient } from '@tanstack/vue-query'
import { ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { toast } from 'vue-sonner'
import { settingsApi } from '@/api/ops'
import type { CloudflareStatus } from '@/api/types'
import { Button } from '@/components/ui/button'
import { confirm } from '@/composables/useConfirm'

/** Other Cloudflare accounts: their domains join the domain list below. */
defineProps<{ status: CloudflareStatus }>()
const { t } = useI18n()
const qc = useQueryClient()
const label = ref('')
const email = ref('')
const key = ref('')
const input = 'h-11 min-w-0 rounded-lg border border-input bg-card px-3 text-base outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 md:h-9 md:text-sm dark:bg-input/30'

const add = useMutation({
  mutationFn: () => settingsApi.addCloudflareAccount({ label: label.value.trim(), email: email.value.trim(), api_token: key.value.trim() }),
  onSuccess: (s) => {
    qc.setQueryData(['cloudflare'], s)
    void qc.invalidateQueries({ queryKey: ['cloudflare-zones'] })
    label.value = email.value = key.value = ''
    toast.success(t('ops.settings.cf.accounts.added'))
  },
})
const remove = useMutation({
  mutationFn: (id: string) => settingsApi.removeCloudflareAccount(id),
  onSuccess: () => {
    void qc.invalidateQueries({ queryKey: ['cloudflare'] })
    void qc.invalidateQueries({ queryKey: ['cloudflare-zones'] })
  },
})
async function askRemove(id: string, name: string) {
  const ok = await confirm({ title: t('ops.settings.cf.accounts.removeTitle', { name }), description: t('ops.settings.cf.accounts.removeBody'), confirmText: t('ops.settings.cf.accounts.remove'), destructive: true })
  if (ok) remove.mutate(id)
}
</script>

<template>
  <section class="flex flex-col gap-3 border-t pt-5" aria-labelledby="cf-accounts">
    <div>
      <h3 id="cf-accounts" class="text-sm font-medium">{{ t('ops.settings.cf.accounts.title') }}</h3>
      <p class="text-[13px] text-muted-foreground">{{ t('ops.settings.cf.accounts.hint') }}</p>
    </div>
    <ul v-if="status.accounts?.length" class="flex flex-col divide-y rounded-lg border">
      <li v-for="a in status.accounts" :key="a.id" class="flex items-center gap-2 px-3 py-2 text-sm">
        <span class="min-w-0 flex-1 truncate font-medium">{{ a.label }}</span>
        <span class="font-mono text-xs text-muted-foreground">…{{ a.hint }}</span>
        <Button variant="ghost" size="icon" class="text-destructive" :aria-label="t('ops.settings.cf.accounts.remove')" @click="askRemove(a.id, a.label)"><Trash2 /></Button>
      </li>
    </ul>
    <form class="grid gap-2 sm:grid-cols-2" novalidate @submit.prevent="label.trim() && key.trim() && add.mutate()">
      <input v-model="label" :class="input" :placeholder="t('ops.settings.cf.accounts.label')" :aria-label="t('ops.settings.cf.accounts.label')" autocomplete="off" />
      <input v-model="email" type="email" :class="input" :placeholder="t('ops.settings.cf.email')" :aria-label="t('ops.settings.cf.email')" autocomplete="off" spellcheck="false" />
      <input v-model="key" type="password" :class="[input, 'sm:col-span-2']" :placeholder="t('ops.settings.cf.token')" :aria-label="t('ops.settings.cf.token')" autocomplete="off" spellcheck="false" />
      <div class="sm:col-span-2">
        <Button type="submit" variant="outline" size="sm" :disabled="!label.trim() || !key.trim() || add.isPending.value"><Plus /> {{ t('ops.settings.cf.accounts.add') }}</Button>
      </div>
    </form>
  </section>
</template>
