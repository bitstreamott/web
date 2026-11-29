<script setup lang="ts">
import { CircleCheck, CircleX, Wand2 } from '@lucide/vue'
import { useMutation, useQuery } from '@tanstack/vue-query'
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { opsNodesApi } from '@/api/ops'
import type { Node } from '@/api/types'
import QueryError from '@/components/common/QueryError.vue'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'
import { confirm } from '@/composables/useConfirm'
import { useFormat } from '@/composables/useFormat'

/** What the server reported about its hardware and OS, plus the kernel tuning helper. */
const props = defineProps<{ node: Node }>()
const { t, te } = useI18n()
const fmt = useFormat()
const inv = computed(() => props.node.inventory)
const speed = (m?: number) => (m ? fmt.bitrate(m * 1e6) : t('ops.nodes.sys.unknownSpeed'))

// After "Apply" we poll until the node reports the result of that request.
const waitingFor = ref('')
const tuning = useQuery({
  queryKey: computed(() => ['node', props.node.id, 'system-tuning']),
  queryFn: () => opsNodesApi.systemTuning(props.node.id),
  refetchInterval: () => (waitingFor.value ? 3000 : 30_000),
  meta: { silent: true },
})
const tv = computed(() => tuning.data.value)
const done = computed(() => !!waitingFor.value && tv.value?.last_result?.id === waitingFor.value)
const differs = computed(() => (tv.value?.rows ?? []).filter((r) => r.differs).length)
const keyId = (k: string) => k.replace(/[.-]/g, '_')
const doc = (k: string) => (te(`ops.nodes.sys.keys.${keyId(k)}`) ? t(`ops.nodes.sys.keys.${keyId(k)}`) : '')
// The root helper reports plain English; show the known messages in the panel language.
const ERR: [RegExp, string][] = [
  [/^must be a whole number$/, 'int'],
  [/^each number must be between (\d+) and (\d+)$/, 'eachRange'],
  [/^must be between (-?\d+) and (-?\d+)$/, 'range'],
  [/^must be (\d+) numbers separated by spaces$/, 'count'],
  [/^numbers must not go down$/, 'order'],
  [/^must be one of (.+)$/, 'oneOf'],
  [/^request is (a symlink|not a regular file|too large|not valid JSON)$/, 'request'],
  [/^some settings are not managed/, 'unknown'],
]
function tuneErr(msg: string): string {
  for (const [re, key] of ERR) {
    const m = msg.match(re)
    if (m) return t(`ops.nodes.sys.err.${key}`, { a: m[1] ?? '', b: m[2] ?? '' })
  }
  return msg
}
const blocked = computed(() => (!tv.value ? '' : !tv.value.online ? t('ops.nodes.sys.offline') : !tv.value.available ? t('ops.nodes.sys.unavailable') : ''))

const apply = useMutation({
  mutationFn: () => opsNodesApi.applyTuning(props.node.id),
  onSuccess: (r) => {
    waitingFor.value = r.request_id
    setTimeout(() => (waitingFor.value = ''), 90_000)
  },
})
async function onApply() {
  const ok = await confirm({ title: t('ops.nodes.sys.applyTitle'), description: t('ops.nodes.sys.applyBody', { count: differs.value }), confirmText: t('ops.nodes.sys.apply') })
  if (ok) apply.mutate()
}
</script>

<template>
  <section class="mb-6 grid gap-4 xl:grid-cols-2">
    <Card>
      <CardHeader>
        <CardTitle><h2>{{ t('ops.nodes.sys.machine') }}</h2></CardTitle>
        <CardDescription>{{ t('ops.nodes.sys.machineHint') }}</CardDescription>
      </CardHeader>
      <CardContent>
        <p v-if="!inv" class="text-sm text-muted-foreground">{{ t('ops.nodes.sys.noInventory') }}</p>
        <dl v-else class="grid grid-cols-[minmax(7rem,auto)_1fr] gap-x-4 gap-y-2 text-sm">
          <dt class="text-muted-foreground">{{ t('ops.nodes.sys.cpu') }}</dt>
          <dd>{{ inv.cpu_model || '-' }} <span v-if="inv.cores" class="text-muted-foreground">({{ t('ops.nodes.sys.cores', { count: inv.cores }, inv.cores) }})</span></dd>
          <dt class="text-muted-foreground">{{ t('dashboard.nodes.ram') }}</dt>
          <dd>{{ inv.mem_total ? fmt.bytes(inv.mem_total) : '-' }}</dd>
          <dt class="text-muted-foreground">{{ t('ops.nodes.sys.os') }}</dt>
          <dd>{{ inv.distro || '-' }} <span v-if="inv.kernel" class="text-muted-foreground">{{ t('ops.nodes.sys.kernel', { v: inv.kernel }) }}</span></dd>
          <template v-if="inv.disks?.length">
            <dt class="text-muted-foreground">{{ t('ops.nodes.sys.disks') }}</dt>
            <dd>
              <ul class="space-y-0.5">
                <li v-for="d in inv.disks" :key="d.mount">
                  <span class="font-mono">{{ d.mount }}</span> {{ t('ops.nodes.sys.diskUse', { used: fmt.bytes(d.used), total: fmt.bytes(d.total) }) }}
                </li>
              </ul>
            </dd>
          </template>
          <template v-if="inv.interfaces?.length">
            <dt class="text-muted-foreground">{{ t('ops.nodes.sys.interfaces') }}</dt>
            <dd>
              <ul class="space-y-0.5">
                <li v-for="i in inv.interfaces" :key="i.name">
                  <span class="font-mono">{{ i.name }}</span> {{ speed(i.speed_mbps) }}
                  <span v-if="!i.up" class="text-destructive">{{ t('ops.nodes.sys.down') }}</span>
                  <span v-if="i.addrs?.length" class="block break-all font-mono text-xs text-muted-foreground">{{ i.addrs.join(', ') }}</span>
                </li>
              </ul>
            </dd>
          </template>
          <template v-if="inv.public_ips?.length">
            <dt class="text-muted-foreground">{{ t('ops.nodes.sys.publicIps') }}</dt>
            <dd class="break-all font-mono">{{ inv.public_ips.join(', ') }}</dd>
          </template>
          <dt class="text-muted-foreground">{{ t('ops.nodes.sys.nofile') }}</dt>
          <dd>{{ inv.nofile_soft ? fmt.number(inv.nofile_soft) : '-' }}</dd>
          <dt class="text-muted-foreground">{{ t('ops.nodes.sys.governor') }}</dt>
          <dd>{{ inv.governor || t('ops.nodes.sys.noGovernor') }}</dd>
          <template v-if="inv.ffmpeg?.length">
            <dt class="text-muted-foreground">FFmpeg</dt>
            <dd>
              <ul class="space-y-0.5">
                <li v-for="f in inv.ffmpeg" :key="f.label"><span class="font-medium">{{ f.label }}</span> <span class="text-muted-foreground">{{ f.version }}</span></li>
              </ul>
            </dd>
          </template>
        </dl>
      </CardContent>
    </Card>

    <Card>
      <CardHeader>
        <CardTitle><h2>{{ t('ops.nodes.sys.title') }}</h2></CardTitle>
        <CardDescription>{{ t('ops.nodes.sys.subtitle') }}</CardDescription>
      </CardHeader>
      <CardContent class="space-y-3">
        <QueryError v-if="tuning.isError.value && !tv" compact :error="tuning.error.value" @retry="tuning.refetch()" />
        <Skeleton v-else-if="!tv" class="h-40 w-full" />
        <p v-else-if="!tv.reported" class="text-sm text-muted-foreground">{{ t('ops.nodes.sys.notReported') }}</p>
        <template v-else>
          <div class="flex flex-wrap items-center gap-3">
            <Button class="h-10 md:h-8" :disabled="!!blocked || !differs || apply.isPending.value || (!!waitingFor && !done)" @click="onApply">
              <Wand2 /> {{ t('ops.nodes.sys.apply') }}
            </Button>
            <p class="text-sm text-muted-foreground" aria-live="polite">
              {{ blocked || (waitingFor && !done ? t('ops.nodes.sys.waiting') : differs ? t('ops.nodes.sys.differs', { count: differs }, differs) : t('ops.nodes.sys.allGood')) }}
            </p>
          </div>
          <div v-if="tv.last_result" :class="['rounded-lg border px-3 py-2 text-sm', tv.last_result.ok ? 'border-success/25 bg-success/8' : 'border-destructive/30 bg-destructive/5']">
            <p class="flex items-center gap-1.5 font-medium">
              <component :is="tv.last_result.ok ? CircleCheck : CircleX" class="size-4" aria-hidden="true" />
              {{ t(tv.last_result.ok ? 'ops.nodes.sys.resultOk' : 'ops.nodes.sys.resultPartial', { when: fmt.dateTime(tv.last_result.at) }) }}
            </p>
            <ul v-if="tv.last_result.errors" class="mt-1 space-y-0.5 text-[13px]">
              <li v-for="(e, k) in tv.last_result.errors" :key="k"><span class="font-mono">{{ k }}</span>: {{ tuneErr(e) }}</li>
            </ul>
          </div>
          <div class="max-h-[28rem] overflow-auto rounded-lg border">
            <table class="w-full text-sm">
              <thead class="sticky top-0 bg-muted text-left text-xs text-muted-foreground">
                <tr>
                  <th scope="col" class="px-3 py-2 font-medium">{{ t('ops.nodes.sys.setting') }}</th>
                  <th scope="col" class="px-3 py-2 font-medium">{{ t('ops.nodes.sys.current') }}</th>
                  <th scope="col" class="px-3 py-2 font-medium">{{ t('ops.nodes.sys.recommended') }}</th>
                </tr>
              </thead>
              <tbody class="divide-y">
                <tr v-for="r in tv.rows" :key="r.key" :class="r.differs ? 'bg-warning/8' : ''">
                  <td class="px-3 py-2 align-top">
                    <span class="block break-all font-mono text-xs">{{ r.key }}</span>
                    <span v-if="doc(r.key)" class="block text-[13px] text-muted-foreground">{{ doc(r.key) }}</span>
                  </td>
                  <td class="px-3 py-2 align-top font-mono text-xs">{{ r.current ?? '-' }}</td>
                  <td class="px-3 py-2 align-top font-mono text-xs">
                    {{ r.recommended ?? '-' }} <span v-if="r.differs" class="sr-only">{{ t('ops.nodes.sys.differsOne') }}</span>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </template>
      </CardContent>
    </Card>
  </section>
</template>
