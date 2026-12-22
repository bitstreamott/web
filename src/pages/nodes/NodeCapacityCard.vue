<script setup lang="ts">
import { Gauge, LoaderCircle } from '@lucide/vue'
import { useMutation, useQueryClient } from '@tanstack/vue-query'
import { watchDebounced } from '@vueuse/core'
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { errorMessage } from '@/api/errors'
import { opsNodesApi } from '@/api/ops'
import type { Node } from '@/api/types'
import CapacitySummary from '@/components/common/CapacitySummary.vue'
import PortSpeedInput from '@/components/common/PortSpeedInput.vue'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'

const props = defineProps<{ node: Node }>()
const { t } = useI18n()
const qc = useQueryClient()
const cap = computed(() => props.node.inventory?.capacity)

const run = useMutation({
  mutationFn: () => opsNodesApi.capacityTest(props.node.id),
  onSuccess: () => qc.invalidateQueries({ queryKey: ['node', props.node.id] }),
  meta: { silent: true },
})

const port = ref<number>()
watch(() => cap.value?.port_mbps, (v) => (port.value = v ?? undefined), { immediate: true })
const savePort = useMutation({
  mutationFn: (n: number) => opsNodesApi.setPortSpeed(props.node.id, n),
  onSuccess: () => qc.invalidateQueries({ queryKey: ['node', props.node.id] }),
  meta: { silent: true },
})
// Saves on its own once typing stops; the button stays for a quick save.
watchDebounced(port, (n) => {
  if (n && n !== cap.value?.port_mbps && !savePort.isPending.value) savePort.mutate(n)
}, { debounce: 1200 })
</script>

<template>
  <Card class="mb-6">
    <CardHeader>
      <CardTitle><h2>{{ t('capacity.title') }}</h2></CardTitle>
      <CardDescription>{{ t('capacity.hint') }}</CardDescription>
    </CardHeader>
    <CardContent class="flex flex-col gap-4">
      <CapacitySummary v-if="cap" :capacity="cap" />
      <p v-else class="text-sm text-muted-foreground">{{ t('capacity.none') }}</p>
      <p v-if="cap && node.max_clients !== cap.clients" class="text-sm text-muted-foreground">
        {{ t('capacity.manual', { n: node.max_clients }) }}
      </p>
      <div v-if="cap" class="flex flex-wrap items-end gap-3">
        <PortSpeedInput v-model="port" />
        <Button type="button" variant="outline" :disabled="!port || port === cap.port_mbps || savePort.isPending.value" @click="port && savePort.mutate(port)">
          {{ t('capacity.port.save') }}
        </Button>
      </div>
      <p v-if="cap && savePort.isSuccess.value && port === cap.port_mbps" role="status" class="text-sm text-muted-foreground">{{ t('capacity.port.saved', { n: cap.port_mbps }) }}</p>
      <p v-if="savePort.isError.value" role="alert" class="text-sm text-destructive">{{ errorMessage(savePort.error.value) }}</p>
      <p v-if="run.isError.value" role="alert" class="text-sm text-destructive">{{ errorMessage(run.error.value) }}</p>
      <div>
        <Button type="button" variant="outline" :disabled="run.isPending.value" @click="run.mutate()">
          <LoaderCircle v-if="run.isPending.value" class="animate-spin" aria-hidden="true" />
          <Gauge v-else aria-hidden="true" />
          {{ run.isPending.value ? t('capacity.testing') : t('capacity.again') }}
        </Button>
      </div>
    </CardContent>
  </Card>
</template>
