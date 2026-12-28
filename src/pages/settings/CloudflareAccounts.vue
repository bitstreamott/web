<script setup lang="ts">
import { Plus } from '@lucide/vue'
import { useMutation, useQueryClient } from '@tanstack/vue-query'
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { toast } from 'vue-sonner'
import { settingsApi } from '@/api/ops'
import type { CloudflareStatus } from '@/api/types'
import ResponsiveDialog from '@/components/common/ResponsiveDialog.vue'
import { Button } from '@/components/ui/button'
import { confirm } from '@/composables/useConfirm'

/** The Cloudflare accounts whose domains the panel can use: the main one, then the others. */
const props = defineProps<{ status: CloudflareStatus }>()
const { t } = useI18n()
const qc = useQueryClient()

// One window for the three cases: first key, new key of the main account, one more account.
const mode = ref<'main' | 'more' | null>(null)
const open = computed({ get: () => mode.value !== null, set: (v) => !v && (mode.value = null) })
const label = ref('')
const email = ref('')
const key = ref('')
const input = 'h-11 w-full min-w-0 rounded-lg border border-input bg-card px-3 text-base outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 md:h-9 md:text-sm dark:bg-input/30'
const ready = computed(() => key.value.trim() !== '' && (mode.value === 'main' || label.value.trim() !== ''))
function show(m: 'main' | 'more') {
  label.value = email.value = key.value = ''
  mode.value = m
}
const save = useMutation({
  mutationFn: () =>
    mode.value === 'main'
      ? settingsApi.setCloudflareToken(key.value.trim(), email.value.trim())
      : settingsApi.addCloudflareAccount({ label: label.value.trim(), email: email.value.trim(), api_token: key.value.trim() }),
  onSuccess: (s) => {
    qc.setQueryData(['cloudflare'], s)
    void qc.invalidateQueries({ queryKey: ['cloudflare-zones'] })
    toast.success(t(mode.value === 'main' ? 'ops.settings.cf.tokenSaved' : 'ops.settings.cf.accounts.added'))
    mode.value = null
  },
})
const remove = useMutation({
  mutationFn: (id: string) => (id ? settingsApi.removeCloudflareAccount(id) : settingsApi.removeCloudflareToken()),
  onSuccess: () => {
    void qc.invalidateQueries({ queryKey: ['cloudflare'] })
    void qc.invalidateQueries({ queryKey: ['cloudflare-zones'] })
  },
})
async function askRemove(id: string, name: string) {
  const ok = await confirm({
    title: t('ops.settings.cf.accounts.removeTitle', { name }),
    description: t(id ? 'ops.settings.cf.accounts.removeBody' : 'ops.settings.cf.removeBody'),
    confirmText: t('ops.settings.cf.accounts.remove'),
    destructive: true,
  })
  if (ok) remove.mutate(id)
}
const rows = computed(() => [{ id: '', label: t('ops.settings.cf.accounts.main'), hint: props.status.token_hint ?? '' }, ...(props.status.accounts ?? [])])
defineExpose({ connect: () => show('main') })
</script>

<template>
  <section v-if="status.token_set" class="flex flex-col gap-3" aria-labelledby="cf-accounts">
    <div class="flex flex-wrap items-center justify-between gap-2">
      <h3 id="cf-accounts" class="text-sm font-bold">{{ t('ops.settings.cf.accounts.title') }}</h3>
      <Button variant="outline" size="sm" class="h-10 md:h-8" @click="show('more')"><Plus /> {{ t('ops.settings.cf.accounts.add') }}</Button>
    </div>
    <ul class="flex flex-col divide-y rounded-lg border">
      <li v-for="a in rows" :key="a.id" class="flex flex-wrap items-center gap-x-2 gap-y-1 px-3 py-2 text-sm">
        <span class="min-w-0 flex-1 basis-40 truncate font-medium">{{ a.label }} <span class="font-mono text-xs font-normal text-muted-foreground">{{ t('ops.settings.cf.accounts.key', { hint: a.hint }) }}</span></span>
        <Button v-if="!a.id" variant="ghost" size="sm" class="h-10 md:h-8" @click="show('main')">{{ t('ops.settings.cf.replaceToken') }}</Button>
        <Button variant="ghost" size="sm" class="h-10 text-destructive md:h-8" @click="askRemove(a.id, a.label)">{{ t('ops.settings.cf.accounts.remove') }}</Button>
      </li>
    </ul>
  </section>

  <ResponsiveDialog v-model:open="open" :title="t(mode === 'more' ? 'ops.settings.cf.accounts.add' : status.token_set ? 'ops.settings.cf.replaceToken' : 'domainsPlan.fresh.connect')" :description="t('ops.settings.cf.tokenHint')">
    <form id="cf-account" class="flex flex-col gap-4 pb-2" novalidate @submit.prevent="ready && save.mutate()">
      <div v-if="mode === 'more'" class="flex flex-col gap-1.5">
        <label for="cf-label" class="text-sm font-medium">{{ t('ops.settings.cf.accounts.label') }}</label>
        <input id="cf-label" v-model="label" :class="input" autocomplete="off" />
      </div>
      <div class="flex flex-col gap-1.5">
        <label for="cf-email" class="text-sm font-medium">{{ t('ops.settings.cf.email') }}</label>
        <input id="cf-email" v-model="email" type="email" :class="input" autocomplete="off" spellcheck="false" />
      </div>
      <div class="flex flex-col gap-1.5">
        <label for="cf-token" class="text-sm font-medium">{{ t('ops.settings.cf.token') }}</label>
        <input id="cf-token" v-model="key" type="password" :class="input" autocomplete="off" autocapitalize="off" spellcheck="false" />
      </div>
    </form>
    <template #footer>
      <Button variant="outline" size="lg" @click="open = false">{{ t('common.cancel') }}</Button>
      <Button type="submit" form="cf-account" size="lg" :disabled="!ready || save.isPending.value">{{ t(mode === 'more' ? 'ops.settings.cf.accounts.add' : 'ops.settings.cf.saveToken') }}</Button>
    </template>
  </ResponsiveDialog>
</template>
