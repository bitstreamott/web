<script setup lang="ts">
import { CircleCheck, LoaderCircle, Trash2 } from '@lucide/vue'
import { useMutation, useQuery, useQueryClient } from '@tanstack/vue-query'
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { toast } from 'vue-sonner'
import { opsNodesApi } from '@/api/ops'
import type { JoinToken } from '@/api/types'
import CopyField from '@/components/common/CopyField.vue'
import QueryError from '@/components/common/QueryError.vue'
import ResponsiveDialog from '@/components/common/ResponsiveDialog.vue'
import { Button } from '@/components/ui/button'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { confirm } from '@/composables/useConfirm'
import { useFormat } from '@/composables/useFormat'
import SkeletonList from '@/components/common/skeletons/SkeletonList.vue'
import { RouterLink } from 'vue-router'
import ProxyBackendsPicker from './ProxyBackendsPicker.vue'
import SshInstallPanel from './SshInstallPanel.vue'

/** Creates a join token and shows the one command to run on the new server (a node, or a proxy fronting chosen nodes). */
const open = defineModel<boolean>('open', { default: false })
const props = withDefaults(defineProps<{ role?: 'node' | 'proxy' }>(), { role: 'node' })
const isProxy = computed(() => props.role === 'proxy')
const backends = ref<number[]>([])
const k = (key: string) => (isProxy.value && ['title', 'description', 'step3', 'does', 'create'].includes(key) ? `ops.nodes.proxy.join.${key}` : `ops.nodes.join.${key}`)
const { t } = useI18n()
const fmt = useFormat()
const qc = useQueryClient()

const note = ref('')
const domain = ref('')
const ttl = ref('60')
const created = ref<JoinToken | null>(null)
watch(open, (v) => {
  if (v) {
    created.value = null
    note.value = ''
    domain.value = ''
    backends.value = []
  }
})

// While the command is shown, poll until the new server uses the key ("waiting for the connection").
const tokens = useQuery({
  queryKey: ['node-join-tokens'],
  queryFn: opsNodesApi.joinTokens,
  enabled: open,
  refetchInterval: (): number | false => (open.value && created.value && !joined.value ? 3000 : false),
  meta: { silent: true },
})
const joined = computed((): number | null => {
  const id = created.value?.id
  return id ? ((tokens.data.value ?? []).find((j) => j.id === id)?.used_by_node_id ?? null) : null
})
watch(joined, (v) => {
  if (v) void qc.invalidateQueries({ queryKey: ['nodes'] })
})
const pending = computed(() => (tokens.data.value ?? []).filter((j) => !j.used_at && new Date(j.expires_at).getTime() > Date.now()))

const create = useMutation({
  mutationFn: () =>
    opsNodesApi.createJoinToken({
      note: note.value.trim() || undefined,
      ttl_minutes: Number(ttl.value),
      domain: domain.value.trim().toLowerCase() || undefined,
      role: props.role,
      proxy_backends: isProxy.value ? backends.value : undefined,
    }),
  onSuccess: (j) => {
    created.value = j
    toast.success(t('ops.nodes.join.created'))
    void qc.invalidateQueries({ queryKey: ['node-join-tokens'] })
  },
})

async function revoke(j: JoinToken) {
  const ok = await confirm({
    title: t('ops.nodes.join.revokeTitle'),
    description: t('ops.nodes.join.revokeBody'),
    confirmText: t('ops.nodes.join.revoke'),
    destructive: true,
  })
  if (!ok) return
  await opsNodesApi.revokeJoinToken(j.id)
  toast.success(t('ops.nodes.join.revoked'))
  void qc.invalidateQueries({ queryKey: ['node-join-tokens'] })
}
</script>

<template>
  <ResponsiveDialog v-model:open="open" :title="t(k('title'))" :description="t(k('description'))" class="sm:max-w-2xl">
    <div v-if="created" class="space-y-4">
      <ol class="list-decimal space-y-1 pl-5 text-sm text-muted-foreground">
        <li>{{ t('ops.nodes.join.step1') }}</li>
        <li>{{ t('ops.nodes.join.step2') }}</li>
        <li>{{ t(k('step3')) }}</li>
      </ol>
      <p class="text-sm text-muted-foreground">{{ t(k('does')) }}</p>
      <CopyField v-if="created.install_command" :label="t('ops.nodes.join.command')" :value="created.install_command" mono wrap />
      <CopyField v-if="created.token" :label="t('ops.nodes.join.token')" :value="created.token" mono secret />
      <SshInstallPanel v-if="created.token" :token="created.token" :domain="domain.trim().toLowerCase()" :role="props.role" />
      <p class="text-[13px] text-muted-foreground">
        {{ t('ops.nodes.join.expires', { when: fmt.relative(created.expires_at) }) }} {{ t('ops.nodes.join.once') }}
      </p>
      <p v-if="joined" class="flex items-center gap-2 rounded-lg border border-success/40 bg-success/10 px-3 py-2 text-sm" role="status">
        <CircleCheck class="size-4 text-success" />
        {{ t('ops.nodes.join.connected') }}
        <RouterLink :to="`/nodes/${joined}`" class="ml-auto font-medium underline" @click="open = false">{{ t('ops.nodes.join.open') }}</RouterLink>
      </p>
      <p v-else class="flex items-center gap-2 rounded-lg border px-3 py-2 text-sm text-muted-foreground" role="status">
        <LoaderCircle class="size-4 animate-spin" />
        {{ t('ops.nodes.join.waiting') }}
      </p>
    </div>
    <form v-else id="add-node-form" class="grid gap-4 sm:grid-cols-[1fr_12rem]" @submit.prevent="create.mutate()">
      <div class="flex flex-col gap-1.5">
        <label for="join-note" class="text-sm font-medium">{{ t('ops.nodes.join.note') }}</label>
        <input
          id="join-note"
          v-model="note"
          maxlength="120"
          :placeholder="t('ops.nodes.join.notePlaceholder')"
          class="h-11 rounded-lg border border-input bg-card px-3 text-base outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 md:h-9 md:text-sm dark:bg-input/30"
        />
      </div>
      <div class="flex flex-col gap-1.5">
        <label for="join-ttl" class="text-sm font-medium">{{ t('ops.nodes.join.ttl') }}</label>
        <Select v-model="ttl">
          <SelectTrigger id="join-ttl" class="h-11 w-full md:h-9"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="60">{{ t('ops.nodes.join.ttl1h') }}</SelectItem>
            <SelectItem value="1440">{{ t('ops.nodes.join.ttl24h') }}</SelectItem>
          </SelectContent>
        </Select>
      </div>
      <div class="flex flex-col gap-1.5 sm:col-span-2">
        <label for="join-domain" class="text-sm font-medium">{{ t('ops.nodes.join.domain') }}</label>
        <input
          id="join-domain"
          v-model="domain"
          inputmode="url"
          autocapitalize="off"
          spellcheck="false"
          maxlength="253"
          placeholder="edge1.example.com"
          aria-describedby="join-domain-hint"
          class="h-11 rounded-lg border border-input bg-card px-3 text-base outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 md:h-9 md:text-sm dark:bg-input/30"
        />
        <p id="join-domain-hint" class="text-[13px] text-muted-foreground">{{ t('ops.nodes.join.domainHint') }}</p>
      </div>
      <div v-if="isProxy" class="flex flex-col gap-3 sm:col-span-2">
        <ProxyBackendsPicker v-model="backends" />
        <p class="rounded-lg bg-muted px-3 py-2 text-[13px] text-muted-foreground">{{ t('ops.nodes.proxy.join.tune') }}</p>
      </div>
    </form>

    <section v-if="!created" class="mt-5">
      <h3 class="mb-2 text-sm font-semibold">{{ t('ops.nodes.join.pending') }}</h3>
      <QueryError v-if="tokens.isError.value" compact :error="tokens.error.value" @retry="tokens.refetch()" />
      <SkeletonList v-else-if="tokens.isPending.value" :rows="2" class="rounded-lg border px-3" />
      <p v-else-if="!pending.length" class="text-sm text-muted-foreground">{{ t('ops.nodes.join.noPending') }}</p>
      <ul v-else class="divide-y rounded-lg border">
        <li v-for="j in pending" :key="j.id" class="flex items-center gap-3 px-3 py-2 text-sm">
          <div class="min-w-0 flex-1">
            <p class="truncate font-medium">{{ j.note || t('ops.nodes.join.noNote') }}</p>
            <p class="text-xs text-muted-foreground">{{ t('ops.nodes.join.expires', { when: fmt.relative(j.expires_at) }) }}</p>
          </div>
          <Button variant="ghost" size="icon" class="size-10 md:size-8" :aria-label="t('ops.nodes.join.revokeFor', { name: j.note || j.id })" @click="revoke(j)">
            <Trash2 />
          </Button>
        </li>
      </ul>
    </section>

    <template #footer>
      <Button v-if="created" size="lg" @click="open = false">{{ t('common.close') }}</Button>
      <template v-else>
        <Button variant="outline" size="lg" @click="open = false">{{ t('common.cancel') }}</Button>
        <Button size="lg" type="submit" form="add-node-form" :disabled="create.isPending.value || (isProxy && !backends.length)">{{ t(k('create')) }}</Button>
      </template>
    </template>
  </ResponsiveDialog>
</template>
