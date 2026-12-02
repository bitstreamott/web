<script setup lang="ts">
import { CircleCheck, LoaderCircle } from '@lucide/vue'
import { useMutation, useQuery, useQueryClient } from '@tanstack/vue-query'
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { toast } from 'vue-sonner'
import { opsNodesApi } from '@/api/ops'
import type { JoinToken } from '@/api/types'
import ResponsiveDialog from '@/components/common/ResponsiveDialog.vue'
import { Button } from '@/components/ui/button'
import { RouterLink } from 'vue-router'
import ProxyBackendsPicker from './ProxyBackendsPicker.vue'
import SshInstallPanel from './SshInstallPanel.vue'

/**
 * Adds a server (a node, or a proxy fronting chosen nodes) with its login and password only:
 * a one-hour join key is made behind the scenes and SshInstallPanel installs with it,
 * showing the install log and status here.
 */
const open = defineModel<boolean>('open', { default: false })
const props = withDefaults(defineProps<{ role?: 'node' | 'proxy' }>(), { role: 'node' })
const isProxy = computed(() => props.role === 'proxy')
const backends = ref<number[]>([])
const k = (key: string) => (isProxy.value && ['title', 'description', 'step3', 'does', 'create'].includes(key) ? `ops.nodes.proxy.join.${key}` : `ops.nodes.join.${key}`)
const { t } = useI18n()
const qc = useQueryClient()

const note = ref('')
const domain = ref('')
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

const create = useMutation({
  mutationFn: () =>
    opsNodesApi.createJoinToken({
      note: note.value.trim() || undefined,
      ttl_minutes: 60,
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

</script>

<template>
  <ResponsiveDialog v-model:open="open" :title="t(k('title'))" :description="t(k('description'))" class="sm:max-w-2xl">
    <div v-if="created" class="space-y-4">
      <p class="text-sm text-muted-foreground">{{ t(k('does')) }}</p>
      <SshInstallPanel v-if="created.token" :token="created.token" :domain="domain.trim().toLowerCase()" :role="props.role" />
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
    <form v-else id="add-node-form" class="grid gap-4" @submit.prevent="create.mutate()">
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


    <template #footer>
      <Button v-if="created" size="lg" @click="open = false">{{ t('common.close') }}</Button>
      <template v-else>
        <Button variant="outline" size="lg" @click="open = false">{{ t('common.cancel') }}</Button>
        <Button size="lg" type="submit" form="add-node-form" :disabled="create.isPending.value || (isProxy && !backends.length)">{{ t(k('create')) }}</Button>
      </template>
    </template>
  </ResponsiveDialog>
</template>
