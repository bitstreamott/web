<script setup lang="ts">
import { Plus } from '@lucide/vue'
import { useMutation, useQuery, useQueryClient } from '@tanstack/vue-query'
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { toast } from 'vue-sonner'
import { settingsApi } from '@/api/ops'
import type { ApiKey, ApiKeyCreated } from '@/api/types'
import CopyField from '@/components/common/CopyField.vue'
import ResponsiveDialog from '@/components/common/ResponsiveDialog.vue'
import { Button } from '@/components/ui/button'
import { confirm } from '@/composables/useConfirm'
import ApiKeyDialog from './ApiKeyDialog.vue'
import ApiKeyList from './ApiKeyList.vue'
import LegacyApiCard from './LegacyApiCard.vue'

/** Two blocks of the same shape: the Bitstream API and the legacy (XUI) API, each with its URL and its keys. */
const { t } = useI18n()
const qc = useQueryClient()
const refresh = () => qc.invalidateQueries({ queryKey: ['api-keys'] })
const nativeUrl = `${location.origin}/api/v1`
const createKind = ref<'native' | 'legacy'>('native')

const createOpen = ref(false)
const openCreate = (k: 'native' | 'legacy') => {
  createKind.value = k
  createOpen.value = true
}
const editing = ref<ApiKey | null>(null)
const editOpen = computed({ get: () => editing.value !== null, set: (v) => !v && (editing.value = null) })
function onUpdated(k: ApiKey) {
  toast.success(t('ops.settings.keys.updated', { name: k.name }))
  void refresh()
}
const revealed = ref<ApiKeyCreated | null>(null)
const revealOpen = computed({ get: () => revealed.value !== null, set: (v) => !v && (revealed.value = null) })
// A legacy key is shown next to the legacy base URL; the XUI client takes them as two fields.
const legacy = useQuery({ queryKey: ['legacy-api'], queryFn: settingsApi.legacyApi, meta: { silent: true } })
const legacyUrl = computed(() => {
  const base = legacy.data.value?.urls[0]
  return revealed.value?.kind === 'legacy' && base && revealed.value.access_code ? `${base}${revealed.value.access_code}/` : ''
})
function onCreated(k: ApiKeyCreated) {
  if (k.kind === 'legacy') void legacy.refetch() // the first legacy key turns the legacy API on
  revealed.value = k
  void refresh()
}

const rotate = useMutation({
  mutationFn: (k: ApiKey) => settingsApi.rotateApiKey(k.id),
  onSuccess: onCreated,
})
async function askRotate(k: ApiKey) {
  const ok = await confirm({
    title: t('ops.settings.keys.rotateTitle', { name: k.name }),
    description: t('ops.settings.keys.rotateBody'),
    confirmText: t('ops.settings.keys.rotate'),
  })
  if (ok) rotate.mutate(k)
}
const rotateCode = useMutation({
  mutationFn: (k: ApiKey) => settingsApi.rotateApiKeyCode(k.id),
  onSuccess: (k) => {
    void refresh()
    toast.success(t('ops.settings.keys.codeChanged', { name: k.name }))
  },
})
async function askRotateCode(k: ApiKey) {
  const ok = await confirm({
    title: t('ops.settings.keys.rotateCodeTitle', { name: k.name }),
    description: t('ops.settings.keys.rotateCodeBody'),
    confirmText: t('ops.settings.keys.rotateCode'),
    destructive: true,
  })
  if (ok) rotateCode.mutate(k)
}
const remove = useMutation({
  mutationFn: (k: ApiKey) => settingsApi.removeApiKey(k.id),
  onSuccess: (_r, k) => {
    void refresh()
    toast.success(t('ops.settings.keys.deleted', { name: k.name }))
  },
})
async function askRemove(k: ApiKey) {
  const ok = await confirm({
    title: t('ops.settings.keys.deleteTitle', { name: k.name }),
    description: t('ops.settings.keys.deleteBody'),
    confirmText: t('ops.settings.keys.delete'),
    destructive: true,
  })
  if (ok) remove.mutate(k)
}
</script>

<template>
  <div class="flex flex-col gap-4">
    <p class="max-w-prose text-sm text-muted-foreground">{{ t('ops.settings.keys.intro') }}</p>

    <section class="flex flex-col gap-3 rounded-xl border bg-card p-4" aria-labelledby="native-api">
      <div class="flex flex-wrap items-start justify-between gap-3">
        <div class="min-w-0">
          <h3 id="native-api" class="text-sm font-medium">{{ t('ops.settings.keys.kinds.native') }}</h3>
          <p class="max-w-prose text-[13px] text-muted-foreground">{{ t('ops.settings.keys.kindHint.native') }}</p>
        </div>
        <Button class="h-10 sm:h-8" @click="openCreate('native')"><Plus /> {{ t('ops.settings.keys.create') }}</Button>
      </div>
      <CopyField :label="t('ops.settings.legacy.url')" :value="nativeUrl" mono />
      <ApiKeyList kind="native" @edit="(k) => (editing = k)" @rotate="askRotate" @remove="askRemove" />
    </section>

    <LegacyApiCard v-if="legacy.data.value" :state="legacy.data.value" @create="openCreate('legacy')">
      <ApiKeyList kind="legacy" :base="legacy.data.value.urls[0]" @edit="(k) => (editing = k)" @rotate="askRotate" @rotate-code="askRotateCode" @remove="askRemove" />
    </LegacyApiCard>
  </div>

  <ApiKeyDialog v-model:open="createOpen" :kind="createKind" @created="onCreated" />
  <ApiKeyDialog v-model:open="editOpen" :editing="editing" @updated="onUpdated" />

  <ResponsiveDialog v-model:open="revealOpen" role="alertdialog" :title="t('ops.settings.keys.revealTitle')" :description="t('ops.settings.keys.revealBody')">
    <div v-if="revealed" class="flex flex-col gap-3 pb-2">
      <CopyField :label="t('ops.settings.keys.secret')" :value="revealed.key" mono />
      <template v-if="legacyUrl">
        <CopyField :label="t('ops.settings.keys.legacyUrl')" :value="legacyUrl" mono wrap />
        <p class="text-[13px] text-muted-foreground">{{ t('ops.settings.keys.legacyUrlHint') }}</p>
      </template>
      <p class="rounded-lg bg-warning/15 px-3 py-2 text-[13px]">{{ t('ops.settings.keys.revealWarn') }}</p>
    </div>
    <template #footer>
      <Button size="lg" @click="revealed = null">{{ t('ops.settings.keys.revealDone') }}</Button>
    </template>
  </ResponsiveDialog>
</template>
