<script setup lang="ts">
import { useMutation, useQuery } from '@tanstack/vue-query'
import { useForm } from 'vee-validate'
import { computed, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { z } from 'zod'
import { groupsApi, settingsApi } from '@/api/ops'
import type { ApiKey, ApiKeyCreated } from '@/api/types'
import QueryError from '@/components/common/QueryError.vue'
import ResponsiveDialog from '@/components/common/ResponsiveDialog.vue'
import FormInput from '@/components/form/FormInput.vue'
import FormSwitch from '@/components/form/FormSwitch.vue'
import FormTextarea from '@/components/form/FormTextarea.vue'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group'
import { Skeleton } from '@/components/ui/skeleton'
import { msg, zodForm } from '@/lib/zod-form'
import { useAuthStore } from '@/stores/auth'
import { isCidr } from './cidr'

/** Creates a key, or edits one when `editing` is set (the secret never changes here, use rotate for that). */
/** kind: the block the dialog was opened from; the type picker is then hidden. */
const props = defineProps<{ editing?: ApiKey | null; kind?: 'native' | 'legacy' }>()
const open = defineModel<boolean>('open', { default: false })
const emit = defineEmits<{ created: [key: ApiKeyCreated]; updated: [key: ApiKey] }>()
const { t, te } = useI18n()
const auth = useAuthStore()

const perms = useQuery({ queryKey: ['permissions'], queryFn: groupsApi.permissions, staleTime: Infinity, meta: { silent: true } })
// A key can only have scopes its owner has.
const allowed = computed(() =>
  (perms.data.value ?? []).filter((p) => auth.role === 'admin' || (auth.user?.permissions ?? []).includes(p.name)),
)
// Legacy (XUI) keys take legacy:* scopes. The server checks the same rules; this only hides what would be refused.
const kind = computed(() => props.editing?.kind ?? form.values.kind)
const legacy = useQuery({ queryKey: ['legacy-api'], queryFn: settingsApi.legacyApi, enabled: computed(() => open.value && kind.value === 'legacy'), meta: { silent: true } })
const held = (names: string[]) => auth.role === 'admin' || names.every((n) => (auth.user?.permissions ?? []).includes(n))
const legacyAllowed = computed(() =>
  (legacy.data.value?.scopes ?? []).filter(
    (s) => held(s.native_scopes) && (!s.admin_only || auth.role === 'admin') && (!s.sensitive || auth.isOwner || auth.can('roles:delegate')),
  ),
)
const scopeList = computed(() => (kind.value === 'legacy' ? legacyAllowed.value : allowed.value))
const scopeQuery = computed(() => (kind.value === 'legacy' ? legacy : perms))
// Native "lines:read" groups by "lines", legacy "legacy:lines:read" by "lines" too.
const groups = computed(() => {
  const m = new Map<string, { name: string; description?: string; sensitive?: boolean }[]>()
  for (const p of scopeList.value) {
    const parts = p.name.split(':')
    const g = (kind.value === 'legacy' ? parts[1] : parts[0]) ?? p.name
    m.set(g, [...(m.get(g) ?? []), p])
  }
  return [...m.entries()]
})

const lines = (s: string) => s.split(/[\n,]/).map((x) => x.trim()).filter(Boolean)
const form = useForm({
  initialValues: { kind: 'native' as 'native' | 'legacy', name: '', scopes: [] as string[], allowed_ips: '', require_signature: false, expires: '' },
  validationSchema: zodForm(
    z.object({
      kind: z.enum(['native', 'legacy']),
      name: z.string().trim().min(1, 'validation.required'),
      scopes: z.array(z.string()).min(1, 'ops.settings.keys.pickScope'),
      allowed_ips: z.string().refine((s) => lines(s).every(isCidr), msg('ops.settings.v.cidr')),
      // Optional: the switch is hidden (and its value dropped) for legacy keys.
      require_signature: z.boolean().optional(),
      expires: z.string(),
    }),
  ),
})
watch(open, (v) => {
  if (!v) return
  const k = props.editing
  form.resetForm(
    k
      ? {
          values: {
            kind: k.kind,
            name: k.name ?? '',
            scopes: [...(k.scopes ?? [])],
            allowed_ips: (k.allowed_ips ?? []).join('\n'),
            require_signature: k.require_signature ?? false,
            expires: k.expires_at ? k.expires_at.slice(0, 10) : '',
          },
        }
      : { values: { kind: props.kind ?? 'native', name: '', scopes: [], allowed_ips: '', require_signature: false, expires: '' } },
  )
})

const scopes = computed(() => form.values.scopes ?? [])
const setKind = (v: unknown) => {
  if (v !== 'native' && v !== 'legacy') return
  form.setFieldValue('kind', v)
  form.setFieldValue('scopes', [])
}
const setScopes = (s: string[]) => form.setFieldValue('scopes', [...new Set(s)])
const toggle = (name: string, on: boolean) => setScopes(on ? [...scopes.value, name] : scopes.value.filter((x) => x !== name))
const groupState = (items: { name: string }[]) => {
  const n = items.filter((i) => scopes.value.includes(i.name)).length
  return n === items.length ? true : n ? 'indeterminate' : false
}
const toggleGroup = (items: { name: string }[], on: boolean) =>
  setScopes(on ? [...scopes.value, ...items.map((i) => i.name)] : scopes.value.filter((x) => !items.some((i) => i.name === x)))
const groupLabel = (g: string) => (te(`ops.settings.keys.groups.${g}`) ? t(`ops.settings.keys.groups.${g}`) : te(`ops.groups.areas.${g}`) ? t(`ops.groups.areas.${g}`) : g)
// The server's descriptions are English: translate by scope name, fall back to its text.
const scopeDesc = (p: { name: string; description?: string }) => {
  const k = p.name.startsWith('legacy:') ? `ops.settings.keys.legacyDesc.${p.name.slice(7).replaceAll(':', '_')}` : `ops.settings.keys.scopeDesc.${p.name.replace(':', '_')}`
  return te(k) ? t(k) : p.description
}

const create = useMutation({
  mutationFn: settingsApi.createApiKey,
  onSuccess: (k) => {
    open.value = false
    emit('created', k)
  },
})
const update = useMutation({
  mutationFn: (body: Parameters<typeof settingsApi.updateApiKey>[1]) => settingsApi.updateApiKey(props.editing!.id, body),
  onSuccess: (k) => {
    open.value = false
    emit('updated', k)
  },
})
const submit = form.handleSubmit((v) => {
  const body = {
    name: v.name.trim(),
    scopes: v.scopes,
    allowed_ips: lines(v.allowed_ips),
    require_signature: kind.value === 'legacy' ? false : (v.require_signature ?? false),
    expires_at: v.expires ? new Date(`${v.expires}T23:59:59`).toISOString() : null,
  }
  if (props.editing) update.mutate(body)
  else create.mutate({ ...body, kind: v.kind })
})
const today = new Date().toISOString().slice(0, 10)
</script>

<template>
  <ResponsiveDialog
    v-model:open="open"
    class="sm:max-w-2xl"
    :title="editing ? t('ops.settings.keys.editTitle', { name: editing.name }) : t('ops.settings.keys.createTitle')"
    :description="editing ? t('ops.settings.keys.editBody') : t('ops.settings.keys.createBody')"
  >
    <form id="key-form" novalidate class="flex max-h-[65dvh] flex-col gap-5 overflow-x-hidden overflow-y-auto pb-2 sm:pr-1" @submit.prevent="submit">
      <FormInput name="name" :label="t('ops.settings.keys.name')" :placeholder="t('ops.settings.keys.namePlaceholder')" />

      <fieldset v-if="!editing && !props.kind" class="flex flex-col gap-2">
        <legend class="mb-1 text-sm font-medium">{{ t('ops.settings.keys.kind') }}</legend>
        <RadioGroup :model-value="form.values.kind" class="sm:grid-cols-2" @update:model-value="setKind">
          <label v-for="k in ['native', 'legacy'] as const" :key="k" class="flex cursor-pointer items-start gap-2 rounded-lg border p-3 has-[[data-state=checked]]:border-primary">
            <RadioGroupItem :value="k" class="mt-0.5" />
            <span class="min-w-0">
              <span class="block text-sm font-medium">{{ t(`ops.settings.keys.kinds.${k}`) }}</span>
              <span class="block text-xs text-muted-foreground">{{ t(`ops.settings.keys.kindHint.${k}`) }}</span>
            </span>
          </label>
        </RadioGroup>
      </fieldset>

      <fieldset class="flex flex-col gap-2" aria-describedby="scopes-error">
        <legend class="mb-1 text-sm font-medium">{{ t('ops.settings.keys.scopes') }}</legend>
        <QueryError v-if="scopeQuery.error.value" compact :error="scopeQuery.error.value" @retry="scopeQuery.refetch()" />
        <Skeleton v-else-if="scopeQuery.isPending.value" class="h-32 rounded-lg" />
        <div v-else class="grid gap-3 sm:grid-cols-2">
          <div v-for="[g, items] in groups" :key="g" class="rounded-lg border p-3">
            <label class="flex items-center gap-2 text-sm font-medium">
              <Checkbox :model-value="groupState(items)" @update:model-value="(v) => toggleGroup(items, v === true)" />
              {{ groupLabel(g) }}
            </label>
            <ul class="mt-2 flex flex-col gap-1.5 pl-6">
              <li v-for="p in items" :key="p.name">
                <label class="flex items-start gap-2 text-[13px]">
                  <Checkbox class="mt-0.5" :model-value="scopes.includes(p.name)" @update:model-value="(v) => toggle(p.name, v === true)" />
                  <span class="min-w-0">
                    <span class="font-mono text-xs">{{ p.name }}</span>
                    <span v-if="scopeDesc(p)" class="block text-xs text-muted-foreground">{{ scopeDesc(p) }}</span>
                    <span v-if="p.sensitive" class="mt-1 block rounded bg-warning/15 px-2 py-1 text-xs">{{ t('ops.settings.keys.sensitiveWarn') }}</span>
                  </span>
                </label>
              </li>
            </ul>
          </div>
        </div>
        <p v-if="form.errors.value.scopes" id="scopes-error" class="text-[13px] font-medium text-destructive">{{ t('ops.settings.keys.pickScope') }}</p>
      </fieldset>

      <FormTextarea
        name="allowed_ips"
        :rows="2"
        :label="t('ops.settings.keys.allowedIps')"
        :description="t(kind === 'legacy' ? 'ops.settings.keys.allowedIpsLegacy' : 'ops.settings.keys.allowedIpsHint')"
      />
      <FormSwitch
        v-if="kind !== 'legacy'"
        name="require_signature"
        :label="t('ops.settings.keys.signature')"
        :description="t('ops.settings.keys.signatureHint')"
      />
      <div class="flex flex-col gap-1.5">
        <label for="key-expires" class="text-sm font-medium">{{ t('ops.settings.keys.expires') }}</label>
        <input
          id="key-expires"
          type="date"
          :min="today"
          :value="form.values.expires"
          aria-describedby="key-expires-hint"
          class="h-11 rounded-lg border border-input bg-card px-3 text-base outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 md:h-9 md:text-sm dark:bg-input/30"
          @input="form.setFieldValue('expires', ($event.target as HTMLInputElement).value)"
        />
        <p id="key-expires-hint" class="text-[13px] text-muted-foreground">{{ t('ops.settings.keys.expiresHint') }}</p>
      </div>
    </form>
    <template #footer>
      <Button variant="outline" size="lg" @click="open = false">{{ t('common.cancel') }}</Button>
      <Button type="submit" form="key-form" size="lg" :disabled="create.isPending.value || update.isPending.value">
        {{ editing ? t('ops.settings.keys.saveKey') : t('ops.settings.keys.create') }}
      </Button>
    </template>
  </ResponsiveDialog>
</template>
