<script setup lang="ts">
import { Gauge, LoaderCircle } from '@lucide/vue'
import { useMutation, useQueryClient } from '@tanstack/vue-query'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { errorMessage } from '@/api/errors'
import { opsNodesApi } from '@/api/ops'
import type { Node } from '@/api/types'
import CapacitySummary from '@/components/common/CapacitySummary.vue'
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
