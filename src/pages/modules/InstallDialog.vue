<script setup lang="ts">
import { ShieldCheck, TriangleAlert } from '@lucide/vue'
import { useMutation, useQuery } from '@tanstack/vue-query'
import { computed, reactive, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { toast } from 'vue-sonner'
import { ApiError } from '@/api/client'
import { errorMessage } from '@/api/errors'
import { modulesApi, storeApi } from '@/api/modules'
import type { Module } from '@/api/types'
import QueryError from '@/components/common/QueryError.vue'
import ResponsiveDialog from '@/components/common/ResponsiveDialog.vue'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { Switch } from '@/components/ui/switch'
import { useAuthStore } from '@/stores/auth'
import ReauthFields from './ReauthFields.vue'
import ServerChecks from './ServerChecks.vue'
import { eventText, filterText, packageError, packageList, permText, problemText, warningText } from './words'

/** Review screen: what the package asks for, in plain words, then the password again and install. */
const props = defineProps<{ plugin: string | null }>()
const emit = defineEmits<{ close: []; installed: [m: Module] }>()
const { t, te } = useI18n()
const auth = useAuthStore()

const open = computed({ get: () => props.plugin !== null, set: (v) => !v && emit('close') })
const review = useQuery({
  queryKey: computed(() => ['modules', 'inspect', props.plugin]),
  queryFn: () => storeApi.inspect(props.plugin!),
  enabled: computed(() => props.plugin !== null),
  gcTime: 0,
  staleTime: Infinity, // each check downloads the package
  refetchOnWindowFocus: false,
  retry: false,
  meta: { silent: true },
})
const r = computed(() => review.data.value)

const password = ref('')
const code = ref('')
const enableNow = ref(true)
// An update starts with the servers it has now.
const nodeIds = ref<number[]>([])
const now = useQuery({
  queryKey: computed(() => ['modules', 'installed', props.plugin]),
  queryFn: () => modulesApi.get(r.value!.id),
  enabled: computed(() => !!r.value?.installed_version),
  gcTime: 0,
  meta: { silent: true },
})
watch(
  () => (r.value?.has_servers ? now.data.value : undefined),
  (m) => (nodeIds.value = m?.nodes.map((n) => n.id) ?? []),
)
const errors = reactive({ password: '', code: '', form: '', detail: '' })
watch(
  () => props.plugin,
  () => {
    password.value = code.value = ''
    enableNow.value = true
    errors.password = errors.code = errors.form = errors.detail = ''
  },
)

const needsCode = computed(() => auth.user?.totp_enabled ?? false)
const blocked = computed(() => !r.value || r.value.problems.length > 0)
const ready = computed(() => !blocked.value && password.value !== '' && (!r.value?.has_servers || nodeIds.value.length > 0) && (!needsCode.value || code.value.trim() !== ''))

const install = useMutation({
  mutationFn: () =>
    storeApi.install(props.plugin!, {
      version: r.value!.version,
      password: password.value,
      code: needsCode.value ? code.value.trim() : '',
      enable: enableNow.value && !r.value!.installed_version, // an update keeps the plugin on or off
      node_ids: r.value!.has_servers ? nodeIds.value : undefined,
    }),
  meta: { silent: true },
  onMutate: () => (errors.password = errors.code = errors.form = errors.detail = ''),
  onSuccess: (m) => {
    const up = r.value?.installed_version
    toast.success(
      up
        ? t('modules.toast.upgraded', { name: m.name, version: m.version })
        : t('modules.toast.installed', { name: m.name }),
      m.python_packages.length ? { description: t('modules.toast.packages', { list: packageList(m) }) } : undefined,
    )
    emit('installed', m)
  },
  onError: (e) => {
    const c = e instanceof ApiError ? e.code : ''
    if (c === 'invalid_password') errors.password = t('errors.invalid_password')
    else if (c === 'totp_invalid' || c === 'invalid_totp') errors.code = t('errors.totp_invalid')
    else if (te(`modules.error.${c}`)) errors.form = t(`modules.error.${c}`)
    else errors.form = errorMessage(e)
    errors.detail = packageError(e) ?? ''
  },
})

// client_routes last and in bold. An update shows what it asks for on top of what it has now.
const all = computed(() => [...(r.value?.permissions ?? [])].sort((a, b) => Number(a === 'client_routes') - Number(b === 'client_routes')))
const had = computed(() => (r.value?.installed_version ? now.data.value?.permissions : undefined))
const added = computed(() => all.value.filter((p) => !had.value?.includes(p)))
const kept = computed(() => all.value.filter((p) => had.value?.includes(p)))
const title = computed(() => {
  if (!r.value) return t('modules.install')
  return r.value.installed_version
    ? t('modules.review.upgradeTitle', { name: r.value.name, version: r.value.version })
    : t('modules.review.title', { name: r.value.name })
})
</script>

<template>
  <ResponsiveDialog
    v-model:open="open"
    :title="title"
    :description="r ? t('modules.review.intro') : undefined"
    class="sm:max-w-lg"
  >
    <div v-if="review.isPending.value" class="flex flex-col gap-3">
      <Skeleton v-for="i in 4" :key="i" class="h-8" />
    </div>
    <p
      v-else-if="review.error.value instanceof ApiError && te(`modules.error.${review.error.value.code}`)"
      role="alert"
      class="rounded-lg bg-destructive/10 px-3 py-2.5 text-sm text-destructive"
    >
      {{ t(`modules.error.${review.error.value.code}`) }}
      <span v-if="packageError(review.error.value)" class="mt-1 block font-mono text-xs break-words">{{ packageError(review.error.value) }}</span>
    </p>
    <QueryError v-else-if="review.error.value" compact :error="review.error.value" @retry="review.refetch()" />
    <form
      v-else-if="r"
      id="install-module"
      class="flex flex-col gap-4 text-sm"
      @submit.prevent="ready && install.mutate()"
    >
      <div>
        <p class="font-medium">
          {{ r.name }}
          <span class="font-normal text-muted-foreground"
            >{{ t('modules.version', { version: r.version }) }} · {{ t('modules.by', { author: r.author }) }}</span
          >
        </p>
        <p v-if="r.description" class="mt-1 text-muted-foreground">{{ r.description }}</p>
        <p v-if="r.installed_version" class="mt-1 text-muted-foreground">
          {{ t('modules.review.upgradeFrom', { version: r.installed_version }) }}
        </p>
      </div>

      <p class="flex gap-2 rounded-lg border border-success/30 bg-success/10 p-3">
        <ShieldCheck class="mt-0.5 size-4 shrink-0 text-success" aria-hidden="true" />
        {{ t('modules.review.signed', { name: r.publisher ?? '' }) }}
      </p>

      <div v-if="r.problems.length" class="rounded-lg border border-destructive/40 p-3" role="alert">
        <p class="font-medium text-destructive">{{ t('modules.review.problems') }}</p>
        <ul class="mt-1 list-disc pl-5">
          <li v-for="p in r.problems" :key="p">{{ problemText(p) }}</li>
        </ul>
      </div>
      <div v-if="r.warnings.length" class="rounded-lg border border-warning/40 bg-warning/10 p-3">
        <p class="flex items-center gap-2 font-medium">
          <TriangleAlert class="size-4" aria-hidden="true" /> {{ t('modules.review.warnings') }}
        </p>
        <ul class="mt-1 list-disc pl-5">
          <li v-for="w in r.warnings" :key="w">{{ warningText(w) }}</li>
        </ul>
      </div>

      <Skeleton v-if="r.installed_version && now.isPending.value" class="h-16" />
      <template v-else-if="had">
        <section :class="added.length > 0 && 'rounded-lg border border-warning/40 bg-warning/10 p-3'">
          <h3 class="flex items-center gap-2 font-medium">
            <TriangleAlert v-if="added.length" class="size-4" aria-hidden="true" /> {{ t('modules.review.newPerms') }}
          </h3>
          <ul v-if="added.length" class="mt-1 list-disc pl-5">
            <li v-for="p in added" :key="p" :class="p === 'client_routes' && 'font-medium'">{{ permText(p) }}</li>
          </ul>
          <p v-else class="mt-1 text-muted-foreground">{{ t('modules.review.noNewPerms') }}</p>
        </section>
        <section v-if="kept.length">
          <h3 class="font-medium">{{ t('modules.review.currentPerms') }}</h3>
          <ul class="mt-1 list-disc pl-5 text-muted-foreground">
            <li v-for="p in kept" :key="p">{{ permText(p) }}</li>
          </ul>
        </section>
      </template>
      <section v-else>
        <h3 class="font-medium">{{ t('modules.review.can') }}</h3>
        <ul v-if="all.length" class="mt-1 list-disc pl-5">
          <li v-for="p in all" :key="p" :class="p === 'client_routes' && 'font-medium'">{{ permText(p) }}</li>
        </ul>
        <p v-else class="mt-1 text-muted-foreground">{{ t('modules.review.noPerms') }}</p>
      </section>
      <section>
        <h3 class="font-medium">{{ t('modules.review.changes') }}</h3>
        <ul v-if="r.filters.length" class="mt-1 list-disc pl-5">
          <li v-for="f in r.filters" :key="f.name">
            {{ filterText(f.name)
            }}<span v-if="f.fail_closed" class="text-muted-foreground">. {{ t('modules.review.failClosed') }}</span>
          </li>
        </ul>
        <p v-else class="mt-1 text-muted-foreground">{{ t('modules.review.noHooks') }}</p>
      </section>
      <section v-if="r.events.length">
        <h3 class="font-medium">{{ t('modules.review.events') }}</h3>
        <ul class="mt-1 list-disc pl-5">
          <li v-for="e in r.events" :key="e">{{ eventText(e) }}</li>
        </ul>
      </section>
      <section v-if="r.jobs.length">
        <h3 class="font-medium">{{ t('modules.review.jobs') }}</h3>
        <ul class="mt-1 list-disc pl-5">
          <li v-for="j in r.jobs" :key="j.name">{{ t('modules.review.job', { name: j.name, cron: j.cron }) }}</li>
        </ul>
      </section>
      <section v-if="r.has_backend || r.has_ui">
        <h3 class="font-medium">{{ t('modules.review.parts') }}</h3>
        <ul class="mt-1 list-disc pl-5">
          <li v-if="r.has_backend">{{ t('modules.review.backend') }}</li>
          <li v-if="r.python">{{ t(`modules.review.python.${r.python.source}`, { version: r.python.version }) }}</li>
          <li v-if="r.python_packages.length">
            {{ t('modules.review.packages') }}
            <span class="font-mono text-xs break-words">{{ packageList(r) }}</span>
          </li>
          <li v-if="r.has_ui">{{ t('modules.review.ui') }}</li>
        </ul>
      </section>

      <section v-if="r.has_servers && !blocked">
        <h3 class="font-medium">{{ t('modules.servers.pick') }}</h3>
        <p class="mt-1 mb-2 text-muted-foreground">{{ t('modules.servers.hint') }}</p>
        <ServerChecks v-model="nodeIds" />
        <p v-if="r.server_calls.length" class="mt-2 text-muted-foreground">{{ t('modules.servers.calls', { list: r.server_calls.join(', ') }) }}</p>
      </section>

      <template v-if="!blocked">
        <ReauthFields
          v-model:password="password"
          v-model:code="code"
          id-prefix="install-module"
          :password-error="errors.password"
          :code-error="errors.code"
        />
        <label v-if="!r.installed_version" class="flex items-center gap-2"
          ><Switch v-model="enableNow" /> {{ t('modules.review.enableNow') }}</label
        >
      </template>
      <div v-if="errors.form" role="alert" class="rounded-lg bg-destructive/10 px-3 py-2.5 text-destructive">
        <p>{{ errors.form }}</p>
        <p v-if="errors.detail" class="mt-1 font-mono text-xs break-words">{{ errors.detail }}</p>
      </div>
      <p v-if="install.isPending.value && r.python_packages.length" role="status" class="text-muted-foreground">
        {{ t('modules.review.packagesWait') }}
      </p>
    </form>
    <template #footer>
      <Button variant="outline" size="lg" @click="emit('close')">{{ t('common.cancel') }}</Button>
      <Button type="submit" form="install-module" size="lg" :disabled="!ready || install.isPending.value">
        {{ r?.installed_version ? t('modules.review.confirmUpgrade') : t('modules.review.confirm') }}
      </Button>
    </template>
  </ResponsiveDialog>
</template>
