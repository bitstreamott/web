<script setup lang="ts">
import { Clock, KeyRound, RefreshCw, Store as StoreIcon, WifiOff } from '@lucide/vue'
import { useMutation, useQuery, useQueryClient } from '@tanstack/vue-query'
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { RouterLink } from 'vue-router'
import { toast } from 'vue-sonner'
import { ApiError } from '@/api/client'
import { errorMessage } from '@/api/errors'
import { storeApi } from '@/api/modules'
import type { StorePlugin } from '@/api/types'
import EmptyState from '@/components/common/EmptyState.vue'
import QueryError from '@/components/common/QueryError.vue'
import ResponsiveDialog from '@/components/common/ResponsiveDialog.vue'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { Textarea } from '@/components/ui/textarea'
import StorePhoto from './StorePhoto.vue'
import { packageError, permText } from './words'

/** The Bitstream plugin store: cards, then one plugin with photos, price and what the license allows. */
const emit = defineEmits<{ install: [id: string]; changed: [] }>()
const { t, te, locale, d } = useI18n()
const qc = useQueryClient()

const store = useQuery({ queryKey: ['modules', 'store'], queryFn: storeApi.list, meta: { silent: true } })
const plugins = computed(() => store.data.value?.plugins ?? [])
const text = (p: StorePlugin) => p.texts[locale.value] ?? p.texts.en!
const note = (v: StorePlugin['versions'][number]) => v.notes[locale.value] ?? v.notes.en ?? ''
function price(p: StorePlugin) {
  if (p.price_type === 'free') return t('modules.store.free')
  const v = new Intl.NumberFormat(locale.value, {
    style: 'currency',
    currency: store.data.value?.currency || 'USD',
  }).format(p.price_cents / 100)
  return p.price_type === 'monthly' ? t('modules.store.perMonth', { price: v }) : v
}

const refresh = useMutation({
  mutationFn: storeApi.refresh,
  meta: { silent: true },
  onSuccess: () => emit('changed'),
  onError: (e) => toast.error(errorMessage(e)),
})

// The open plugin follows the list, so an install or a request shows at once.
const openId = ref<string | null>(null)
const cur = computed(() => plugins.value.find((p) => p.id === openId.value) ?? null)
const open = computed({ get: () => cur.value !== null, set: (v) => !v && (openId.value = null) })
const ask = ref('')
function show(p: StorePlugin) {
  ask.value = ''
  openId.value = p.id
}
/** Free plugins need no grant before installing: installing asks for it. */
const mayInstall = (p: StorePlugin) => p.grant.ok || (p.price_type === 'free' && p.grant.reason === 'no_grant')
const request = useMutation({
  mutationFn: (p: StorePlugin) => storeApi.request(p.id, ask.value.trim()),
  meta: { silent: true },
  onSuccess: async () => {
    toast.success(t('modules.store.requested'))
    await qc.invalidateQueries({ queryKey: ['modules', 'store'] })
  },
  onError: (e) => toast.error(errorMessage(e)),
})
/** An update goes straight away: this dialog already shows what changes, and the password was asked on install. */
const update = useMutation({
  mutationFn: (p: StorePlugin) => storeApi.install(p.id, { version: p.version }),
  meta: { silent: true },
  onSuccess: (m, p) => {
    toast.success(t('modules.toast.upgraded', { name: text(p).name, version: m.version }))
    openId.value = null
    emit('changed')
  },
  onError: (e, p) => {
    // This version brings a part that runs on servers: the install screen asks which ones.
    if (e instanceof ApiError && e.code === 'servers_required') return install(p)
    const key = `modules.error.${e instanceof ApiError ? e.code : ''}`
    toast.error(te(key) ? t(key) : errorMessage(e), { description: packageError(e) })
  },
})
function install(p: StorePlugin) {
  openId.value = null
  emit('install', p.id)
}
</script>

<template>
  <QueryError v-if="store.error.value && !store.data.value" :error="store.error.value" @retry="store.refetch()" />
  <div v-else-if="store.isPending.value" class="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
    <Skeleton v-for="i in 3" :key="i" class="h-32" />
  </div>
  <EmptyState
    v-else-if="store.data.value?.state === 'no_license'"
    :icon="KeyRound"
    :title="t('modules.store.noLicense')"
    :description="t('modules.store.noLicenseBody')"
  >
    <Button as-child
      ><RouterLink to="/license">{{ t('modules.store.openLicense') }}</RouterLink></Button
    >
  </EmptyState>
  <EmptyState
    v-else-if="store.data.value?.state === 'unreachable'"
    :icon="WifiOff"
    :title="t('modules.store.unreachable')"
    :description="t('modules.store.unreachableBody')"
  >
    <Button :disabled="store.isFetching.value" @click="store.refetch()"><RefreshCw /> {{ t('ops.common.retry') }}</Button>
  </EmptyState>
  <EmptyState
    v-else-if="store.data.value?.state === 'soon' && !plugins.length"
    :icon="Clock"
    :title="t('modules.store.soon')"
    :description="t('modules.store.soonBody')"
  />
  <EmptyState
    v-else-if="!plugins.length"
    :icon="StoreIcon"
    :title="t('modules.store.empty')"
    :description="t('modules.store.emptyBody')"
  />
  <template v-else>
    <ul class="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
      <li v-for="p in plugins" :key="p.id">
        <button
          type="button"
          class="flex h-full w-full gap-3 rounded-xl border bg-card p-4 text-left outline-none hover:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
          @click="show(p)"
        >
          <StorePhoto :id="p.icon" alt="" class="size-14 shrink-0 rounded-lg" />
          <span class="flex min-w-0 flex-1 flex-col gap-1">
            <span class="font-semibold">{{ text(p).name }}</span>
            <span class="line-clamp-2 text-sm text-muted-foreground">{{ text(p).short }}</span>
            <span class="mt-auto flex flex-wrap items-center gap-2 pt-1 text-sm">
              <span class="font-medium">{{ price(p) }}</span>
              <Badge v-if="p.update">{{ t('modules.store.update') }}</Badge>
              <Badge v-else-if="p.installed_version" variant="secondary">{{ t('modules.store.installed') }}</Badge>
            </span>
          </span>
        </button>
      </li>
    </ul>
    <Button variant="outline" class="self-start" :disabled="refresh.isPending.value" @click="refresh.mutate()"
      ><RefreshCw /> {{ t('modules.store.refresh') }}</Button
    >
  </template>

  <ResponsiveDialog
    v-model:open="open"
    :title="cur ? text(cur).name : ''"
    :description="cur ? text(cur).short : undefined"
    class="sm:max-w-2xl"
  >
    <div v-if="cur" class="flex flex-col gap-4 text-sm">
      <div
        v-if="cur.photos.length"
        class="flex snap-x gap-3 overflow-x-auto pb-1"
        tabindex="0"
        :aria-label="t('modules.store.photos')"
      >
        <StorePhoto
          v-for="(id, i) in cur.photos"
          :id="id"
          :key="id"
          :alt="t('modules.store.photo', { n: i + 1, name: text(cur).name })"
          class="aspect-video h-48 shrink-0 snap-start rounded-lg border sm:h-60"
        />
      </div>
      <p class="flex flex-wrap items-center gap-x-3 gap-y-1">
        <span class="text-base font-semibold">{{ price(cur) }}</span>
        <span class="text-muted-foreground">{{ t('modules.version', { version: cur.version }) }}</span>
        <span v-if="cur.installed_version" class="text-muted-foreground">{{
          t('modules.store.youHave', { version: cur.installed_version })
        }}</span>
        <span v-if="cur.grant.ok && cur.grant.ends_at" class="text-muted-foreground">{{
          t('modules.store.endsAt', { date: d(new Date(cur.grant.ends_at)) })
        }}</span>
      </p>
      <p class="whitespace-pre-line">{{ text(cur).description }}</p>
      <p v-if="!cur.compatible" class="rounded-lg border border-warning/40 bg-warning/10 p-3">
        {{ t('modules.store.incompatible') }}
      </p>
      <section v-if="cur.permissions.length">
        <h3 class="font-medium">{{ t('modules.review.can') }}</h3>
        <ul class="mt-1 list-disc pl-5">
          <li v-for="p in cur.permissions" :key="p">{{ permText(p) }}</li>
        </ul>
      </section>
      <section v-if="cur.versions.some(note)">
        <h3 class="font-medium">{{ t('modules.store.changes') }}</h3>
        <div v-for="v in cur.versions" :key="v.version" class="mt-2">
          <p class="text-muted-foreground">
            {{ t('modules.version', { version: v.version }) }} · {{ d(new Date(v.at)) }}
          </p>
          <p class="whitespace-pre-line">{{ note(v) }}</p>
        </div>
      </section>
      <template v-if="!mayInstall(cur)">
        <p v-if="cur.grant.reason !== 'no_grant'" class="rounded-lg bg-destructive/10 px-3 py-2.5 text-destructive">
          {{ t(`modules.reason.${cur.grant.reason}`) }}
        </p>
        <p v-if="cur.request === 'pending'" class="rounded-lg border p-3">{{ t('modules.store.pending') }}</p>
        <template v-else>
          <p v-if="cur.request === 'refused'" class="text-muted-foreground">{{ t('modules.store.refused') }}</p>
          <label class="flex flex-col gap-1.5">
            <span class="font-medium">{{ t('modules.store.note') }}</span>
            <Textarea v-model="ask" maxlength="500" rows="2" />
          </label>
        </template>
      </template>
    </div>
    <template #footer>
      <Button variant="outline" size="lg" @click="openId = null">{{ t('common.close') }}</Button>
      <template v-if="cur">
        <template v-if="mayInstall(cur)">
          <Button
            v-if="!cur.installed_version || cur.update"
            size="lg"
            :disabled="!cur.compatible || update.isPending.value"
            @click="cur.update ? update.mutate(cur) : install(cur)"
          >
            {{ cur.update ? t('modules.review.confirmUpgrade') : t('modules.review.confirm') }}
          </Button>
        </template>
        <Button
          v-else-if="cur.request !== 'pending'"
          size="lg"
          :disabled="request.isPending.value"
          @click="request.mutate(cur)"
          >{{ t('modules.store.request') }}</Button
        >
      </template>
    </template>
  </ResponsiveDialog>
</template>
