<script setup lang="ts">
import { LoaderCircle } from '@lucide/vue'
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { toast } from 'vue-sonner'
import { domainsApi } from '@/api/domains'
import type { DomainsPlan } from '@/api/types'
import ResponsiveDialog from '@/components/common/ResponsiveDialog.vue'
import { Button } from '@/components/ui/button'
import { Switch } from '@/components/ui/switch'
import HostPicker from './HostPicker.vue'
import PendingZones from './PendingZones.vue'
import SaveProgress from './SaveProgress.vue'
import { useAddressSave } from './useAddressSave'

/** Changes one address, the panel's or the apps', and says what happens before saving. */
const props = defineProps<{ kind: 'panel' | 'apps'; plan: DomainsPlan; zones: string[]; connected: boolean; hide?: boolean; /** The server keeps the old address working. */ keepsOld: boolean }>()
const open = defineModel<boolean>('open', { default: false })
const { t, te } = useI18n()
const s = useAddressSave()

const field = computed(() => (props.kind === 'panel' ? 'admin_panel' : 'client_api'))
const flag = computed(() => (props.kind === 'panel' ? 'admin_proxied' : 'client_proxied'))
const was = computed(() => props.plan[field.value])
const host = ref('')
const proxied = ref(true)
watch(open, (o) => {
  if (!o) return
  s.reset()
  host.value = was.value
  proxied.value = props.hide || !was.value ? true : props.plan[flag.value]
}, { immediate: true })

const name = computed(() => host.value.trim().toLowerCase())
const moved = computed(() => Boolean(was.value) && Boolean(name.value) && name.value !== was.value)
const changed = computed(() => name.value !== was.value || proxied.value !== props.plan[flag.value] || Boolean(s.failed.value))
const error = computed(() => {
  const c = s.fields.value[field.value]
  return c ? (te(`domainsPlan.errors.${c}`) ? t(`domainsPlan.errors.${c}`) : c) : ''
})
const effects = computed(() => {
  if (!moved.value) return []
  const old = t(props.keepsOld ? `domainsPlan.change.${props.kind}OldKept` : `domainsPlan.change.${props.kind}OldLost`, { host: was.value })
  return props.kind === 'panel' ? [t('domainsPlan.change.panelClients'), old, t('domainsPlan.change.panelLogin')] : [old, t('domainsPlan.change.appsLists')]
})

async function submit() {
  if (!name.value || !changed.value || s.busy.value) return
  const ok = await s.run([{ host: name.value }], () => domainsApi.save({ ...props.plan, [field.value]: name.value, [flag.value]: proxied.value }))
  if (!ok) return
  toast.success(t(`domainsPlan.change.${props.kind}Saved`))
  if (!s.pending.value.length) open.value = false
}
</script>

<template>
  <ResponsiveDialog v-model:open="open" class="sm:max-w-lg" :title="t(`domainsPlan.change.${was ? kind : `${kind}New`}`)" :description="t(`domainsPlan.uses.${kind}`)">
    <form id="address-form" class="flex flex-col gap-4 pb-2" novalidate @submit.prevent="submit">
      <p v-if="was" class="text-sm text-muted-foreground">
        {{ t('domainsPlan.change.today') }} <span class="font-mono [overflow-wrap:anywhere] text-foreground">{{ was }}</span>
      </p>
      <div class="flex flex-col gap-1.5">
        <label for="address-host" class="text-sm font-medium">{{ t('domainsPlan.change.new') }}</label>
        <HostPicker id="address-host" v-model="host" :zones="zones" :sub="kind === 'panel' ? 'panel' : ''" :placeholder="t(`domainsPlan.placeholders.${field}`)" :invalid="Boolean(error)" describedby="address-hint" />
        <p id="address-hint" :class="['text-[13px]', error ? 'text-destructive' : 'font-mono [overflow-wrap:anywhere] text-muted-foreground']">{{ error || name }}</p>
      </div>
      <label class="flex items-start justify-between gap-4">
        <span>
          <span class="block text-sm font-medium">{{ t('domainsPlan.hide.label') }}</span>
          <span class="block text-[13px] text-muted-foreground">{{ t('domainsPlan.hide.hint') }}</span>
        </span>
        <Switch v-model="proxied" />
      </label>
      <div v-if="effects.length" class="rounded-lg bg-muted/60 px-3 py-2.5 text-sm">
        <p class="font-medium">{{ t('domainsPlan.change.effects') }}</p>
        <ul class="mt-1 list-disc space-y-1 ps-5 text-muted-foreground">
          <li v-for="e in effects" :key="e">{{ e }}</li>
        </ul>
      </div>
      <p v-if="!connected" class="text-[13px] text-muted-foreground">{{ t('domainsPlan.change.byHand') }}</p>
      <SaveProgress :step="s.step.value" :failed="error ? '' : s.failed.value" :busy="s.busy.value" />
      <PendingZones :zones="s.pending.value" />
    </form>
    <template #footer>
      <Button variant="outline" size="lg" @click="open = false">{{ t(s.pending.value.length ? 'common.close' : 'common.cancel') }}</Button>
      <Button type="submit" form="address-form" size="lg" :disabled="!name || !changed || s.busy.value">
        <LoaderCircle v-if="s.busy.value" class="animate-spin" aria-hidden="true" /> {{ t(s.failed.value ? 'domainsPlan.steps.retry' : 'domainsPlan.steps.submit') }}
      </Button>
    </template>
  </ResponsiveDialog>
</template>
