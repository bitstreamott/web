<script setup lang="ts">
import { Plus, RotateCw } from '@lucide/vue'
import { useMutation, useQueryClient } from '@tanstack/vue-query'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { toast } from 'vue-sonner'
import { settingsApi } from '@/api/ops'
import type { LegacyApi } from '@/api/types'
import CopyField from '@/components/common/CopyField.vue'
import { Button } from '@/components/ui/button'
import { Switch } from '@/components/ui/switch'
import { confirm } from '@/composables/useConfirm'
import { useAuthStore } from '@/stores/auth'

/** The legacy API (XUI compatible): on/off, base URLs, access code and supported actions. */
const props = defineProps<{ state: LegacyApi }>()
const emit = defineEmits<{ create: [] }>()
const { t } = useI18n()
const auth = useAuthStore()
const qc = useQueryClient()
// The server allows these only to admins with settings:write.
const canManage = computed(() => auth.role === 'admin' && auth.can('settings:write'))
const store = (s: LegacyApi) => qc.setQueryData(['legacy-api'], s)

const toggle = useMutation({
  mutationFn: settingsApi.updateLegacyApi,
  onSuccess: (s) => {
    store(s)
    toast.success(t(s.enabled ? 'ops.settings.legacy.turnedOn' : 'ops.settings.legacy.turnedOff'))
  },
})
const rotate = useMutation({
  mutationFn: settingsApi.rotateLegacyCode,
  onSuccess: (s) => {
    store(s)
    toast.success(t('ops.settings.legacy.codeChanged'))
  },
})
async function askRotate() {
  const ok = await confirm({
    title: t('ops.settings.legacy.rotateTitle'),
    description: t('ops.settings.legacy.rotateBody'),
    confirmText: t('ops.settings.legacy.rotate'),
    destructive: true,
  })
  if (ok) rotate.mutate()
}
</script>

<template>
  <section class="flex flex-col gap-3 rounded-xl border bg-card p-4" aria-labelledby="legacy-api">
    <div class="flex flex-wrap items-start justify-between gap-3">
      <div class="min-w-0">
        <h3 id="legacy-api" class="text-sm font-medium">{{ t('ops.settings.legacy.title') }}</h3>
        <p class="max-w-prose text-[13px] text-muted-foreground">{{ t('ops.settings.legacy.intro') }}</p>
      </div>
      <div class="flex flex-wrap items-center gap-3">
        <label v-if="canManage" class="flex items-center gap-2 text-sm">
          <Switch :model-value="props.state.enabled" :disabled="toggle.isPending.value" @update:model-value="(v: boolean) => toggle.mutate(v)" />
          {{ t(props.state.enabled ? 'ops.settings.legacy.on' : 'ops.settings.legacy.off') }}
        </label>
        <span v-else class="text-sm text-muted-foreground">{{ t(props.state.enabled ? 'ops.settings.legacy.on' : 'ops.settings.legacy.off') }}</span>
        <Button class="h-10 sm:h-8" @click="emit('create')"><Plus /> {{ t('ops.settings.keys.create') }}</Button>
      </div>
    </div>
    <p v-if="!props.state.enabled" class="text-[13px] text-muted-foreground">{{ t('ops.settings.legacy.offHint') }}</p>
    <CopyField v-for="(u, i) in props.state.urls" :key="u" :label="i === 0 ? t('ops.settings.legacy.url') : t('ops.settings.legacy.otherUrl')" :value="u" mono />
    <div class="flex flex-wrap items-start justify-between gap-2">
      <details class="text-sm">
        <summary class="cursor-pointer text-[13px] font-medium">{{ t('ops.settings.legacy.actions', { count: props.state.actions.length }) }}</summary>
        <ul class="mt-2 flex flex-wrap gap-1.5">
          <li v-for="a in props.state.actions" :key="a" class="rounded bg-muted px-1.5 py-0.5 font-mono text-xs">{{ a }}</li>
        </ul>
      </details>
      <Button v-if="canManage" variant="outline" size="sm" :disabled="rotate.isPending.value" @click="askRotate"><RotateCw /> {{ t('ops.settings.legacy.rotate') }}</Button>
    </div>
    <slot />
  </section>
</template>
