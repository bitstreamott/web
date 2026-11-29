<script setup lang="ts">
import { Eye, EyeOff, Search } from '@lucide/vue'
import { useMutation, useQuery, useQueryClient } from '@tanstack/vue-query'
import { useForm } from 'vee-validate'
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { toast } from 'vue-sonner'
import { z } from 'zod'
import { groupsApi, rolesApi } from '@/api/ops'
import type { Permission, RoleCreate, UserGroup } from '@/api/types'
import ResponsiveDialog from '@/components/common/ResponsiveDialog.vue'
import FormInput from '@/components/form/FormInput.vue'
import FormSwitch from '@/components/form/FormSwitch.vue'
import FormTextarea from '@/components/form/FormTextarea.vue'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import { navFor, navLabelKey } from '@/config/navigation'
import { groupName } from '@/lib/ops'
import { zodForm } from '@/lib/zod-form'
import { useAuthStore } from '@/stores/auth'

/**
 * Create, edit or view a staff role. Permissions you do not hold, and sensitive ones unless you are
 * the owner (or may delegate), are shown but locked: the server refuses them anyway.
 */
const props = defineProps<{ role: UserGroup | null }>()
const open = defineModel<boolean>('open', { default: false })
const { t, te } = useI18n()
const qc = useQueryClient()
const auth = useAuthStore()

const perms = useQuery({ queryKey: ['ops', 'permissions'], queryFn: groupsApi.permissions, staleTime: Infinity })
const catalog = computed(() => (perms.data.value ?? []).filter((p) => p.roles.includes('admin')))

const locked = computed(() => props.role?.builtin === 'owner' || !auth.can('roles:write'))
const canDelegate = computed(() => auth.isOwner || auth.can('roles:delegate'))
/** Why a box is locked, or '' when it can change. */
function lockReason(p: Permission): string {
  if (locked.value) return ''
  if (!auth.can(p.name)) return t('ops.roles.lockNotHeld')
  if (p.sensitive && !canDelegate.value) return t('ops.roles.lockSensitive')
  return ''
}

const schema = z.object({
  name: z.string().trim().min(1, 'validation.required').max(64, 'validation.invalid'),
  description: z.string().max(500, 'validation.invalid'),
  require_2fa: z.boolean(),
  permissions: z.array(z.string()),
})
type Values = z.input<typeof schema>
const expand = (list: string[] | undefined) => (list?.includes('*') ? catalog.value.map((p) => p.name) : (list ?? []))
const initial = (g: UserGroup | null): Values => ({
  name: g ? groupName(g.name) : '',
  description: g?.builtin && te(`ops.roles.builtin.${g.builtin}`) ? t(`ops.roles.builtin.${g.builtin}`) : (g?.description ?? ''),
  require_2fa: g?.require_2fa ?? false,
  permissions: expand(g?.permissions ?? ['lines:read', 'tickets:read']),
})
const { handleSubmit, values, setFieldValue, resetForm, isSubmitting } = useForm({ validationSchema: zodForm(schema), initialValues: initial(props.role) })
const search = ref('')
const preview = ref(false)
watch([open, () => perms.data.value], ([v]) => {
  if (v) resetForm({ values: initial(props.role) })
  if (v) search.value = ''
})
watch(open, (v) => v && (preview.value = false))

const areaLabel = (a: string) => (te(`ops.groups.areas.${a}`) ? t(`ops.groups.areas.${a}`) : a)
const verbLabel = (p: Permission) => {
  const v = p.name.split(':')[1] ?? p.name
  return te(`ops.groups.verbs.${v}`) ? t(`ops.groups.verbs.${v}`) : v
}
const permText = (p: Permission) => {
  const [a, v] = p.name.split(':')
  return te(`ops.perms.${a}.${v}`) ? t(`ops.perms.${a}.${v}`) : p.description
}
const areas = computed(() => {
  const q = search.value.trim().toLocaleLowerCase()
  const byArea = new Map<string, Permission[]>()
  for (const p of catalog.value) {
    const hay = `${p.name} ${areaLabel(p.area)} ${verbLabel(p)} ${permText(p)}`.toLocaleLowerCase()
    if (q && !hay.includes(q)) continue
    byArea.set(p.area, [...(byArea.get(p.area) ?? []), p])
  }
  // Read first, then write, so every area reads the same way.
  return [...byArea.entries()].map(([area, list]) => ({ area, list: list.sort((x, y) => (x.access === y.access ? 0 : x.access === 'read' ? -1 : 1)) }))
})
const has = (p: string) => (values.permissions ?? []).includes(p)
function setPerm(p: string, on: boolean) {
  const cur = (values.permissions ?? []).filter((x) => x !== p)
  setFieldValue('permissions', on ? [...cur, p] : cur)
}

// "See as this role": the menu exactly as navFor builds it for someone with these permissions.
const previewNav = computed(() =>
  navFor('admin', (p) => has(p))
    .map((g) => ({ ...g, items: g.items.filter((i) => !i.menuHidden) }))
    .filter((g) => g.items.length > 0),
)

const save = useMutation({
  mutationFn: (body: RoleCreate) => (props.role ? rolesApi.update(props.role.id, body) : rolesApi.create(body)),
  onSuccess: (g) => {
    toast.success(t(props.role ? 'ops.roles.toast.saved' : 'ops.roles.toast.created', { name: g.name }))
    void qc.invalidateQueries({ queryKey: ['ops', 'roles'] })
    void qc.invalidateQueries({ queryKey: ['ops', 'groups'] })
    open.value = false
  },
})
const submit = handleSubmit((v) => {
  const body: RoleCreate = { name: v.name, description: v.description, require_2fa: v.require_2fa, permissions: v.permissions }
  // Built-in roles keep their stored name (it is shown translated).
  if (props.role?.builtin) body.name = props.role.name
  return save.mutateAsync(body)
})
const title = computed(() =>
  !props.role ? t('ops.roles.form.createTitle') : locked.value ? groupName(props.role.name) : t('ops.roles.form.editTitle', { name: groupName(props.role.name) }),
)
</script>

<template>
  <ResponsiveDialog v-model:open="open" :title="title" :description="role?.builtin === 'owner' ? t('ops.roles.ownerHint') : undefined" class="sm:max-w-3xl">
    <form id="role-form" class="flex flex-col gap-5 pb-2" @submit.prevent="submit">
      <!-- Native fieldset disabled locks every control inside. -->
      <fieldset :disabled="locked" class="flex flex-col gap-5">
        <div class="grid gap-4 sm:grid-cols-2">
          <fieldset :disabled="locked || Boolean(role?.builtin)">
            <FormInput name="name" :label="t('ops.roles.form.name')" :placeholder="t('ops.roles.form.namePlaceholder')" />
          </fieldset>
          <FormSwitch name="require_2fa" :label="t('ops.groups.form.require2fa')" :description="t('ops.groups.form.require2faHint')" />
        </div>
        <FormTextarea name="description" :label="t('ops.roles.form.description')" :placeholder="t('ops.roles.form.descriptionPlaceholder')" :rows="2" />
      </fieldset>

      <fieldset class="flex flex-col gap-3">
        <legend class="mb-1 text-sm font-semibold">{{ t('ops.groups.form.permissions') }}</legend>
        <div class="flex flex-wrap items-center gap-2">
          <div class="relative min-w-48 flex-1">
            <Search class="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
            <Input v-model="search" type="search" class="pl-8" :placeholder="t('ops.roles.form.search')" :aria-label="t('ops.roles.form.search')" />
          </div>
          <Button type="button" variant="outline" :aria-pressed="preview" @click="preview = !preview">
            <EyeOff v-if="preview" /><Eye v-else /> {{ t('ops.roles.form.preview') }}
          </Button>
        </div>

        <div v-if="preview" class="rounded-lg border bg-muted/30 p-3" data-testid="role-preview">
          <p class="mb-2 text-[13px] text-muted-foreground">{{ t('ops.roles.form.previewHint') }}</p>
          <p v-if="!previewNav.length" class="text-sm">{{ t('ops.roles.form.previewEmpty') }}</p>
          <div class="grid gap-3 sm:grid-cols-3">
            <div v-for="g in previewNav" :key="g.id">
              <p class="text-xs font-medium text-muted-foreground uppercase">{{ t(`navGroup.${g.id}`) }}</p>
              <ul class="mt-1 flex flex-col gap-1">
                <li v-for="i in g.items" :key="i.name" class="flex items-center gap-2 text-sm">
                  <component :is="i.icon" class="size-4 text-muted-foreground" aria-hidden="true" />{{ t(navLabelKey(i.name, 'admin')) }}
                </li>
              </ul>
            </div>
          </div>
        </div>

        <div class="grid gap-2 sm:grid-cols-2">
          <div v-for="a in areas" :key="a.area" class="rounded-lg border p-3">
            <p class="flex min-h-7 items-center gap-2 text-sm font-medium">
              {{ areaLabel(a.area) }}
              <Badge v-if="a.list.some((p) => p.sensitive)" variant="destructive">{{ t('ops.roles.sensitive') }}</Badge>
            </p>
            <div class="mt-1 flex flex-col gap-1">
              <label v-for="p in a.list" :key="p.name" class="flex items-start gap-2.5 text-sm" :title="lockReason(p) || undefined">
                <Checkbox class="mt-0.5" :model-value="has(p.name)" :disabled="locked || Boolean(lockReason(p))" @update:model-value="(v) => setPerm(p.name, v === true)" />
                <span class="flex flex-col">
                  <span class="flex items-center gap-1.5">{{ verbLabel(p) }}<Badge v-if="p.sensitive" variant="destructive" class="px-1.5 text-[11px]">{{ t('ops.roles.sensitive') }}</Badge></span>
                  <span class="text-[13px] text-muted-foreground">{{ permText(p) }}</span>
                  <span v-if="lockReason(p)" class="text-[12px] text-muted-foreground italic">{{ lockReason(p) }}</span>
                </span>
              </label>
            </div>
          </div>
          <p v-if="!areas.length && !perms.isPending.value" class="text-sm text-muted-foreground">{{ t('ops.roles.form.noMatch') }}</p>
        </div>
      </fieldset>
    </form>
    <template #footer>
      <Button variant="outline" size="lg" @click="open = false">{{ locked ? t('common.close') : t('common.cancel') }}</Button>
      <Button v-if="!locked" type="submit" form="role-form" size="lg" :disabled="isSubmitting">{{ role ? t('ops.roles.form.save') : t('ops.roles.form.create') }}</Button>
    </template>
  </ResponsiveDialog>
</template>
