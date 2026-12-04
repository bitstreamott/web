<script setup lang="ts">
import { Gauge } from '@lucide/vue'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import type { NodeCapacity } from '@/api/types'
import { useFormat } from '@/composables/useFormat'

/** The result of a capacity test: what one machine can serve, and why. Used by the setup wizard and the node page. */
const props = defineProps<{ capacity: NodeCapacity }>()
const { t } = useI18n()
const fmt = useFormat()
const c = computed(() => props.capacity)
const mbps = (v?: number) => (v ? fmt.bitrate(v * 1e6) : '-')
// No speed test and no card speed: the backend counted with 1 Gb/s.
const assumed = computed(() => !c.value.up_mbps && !c.value.link_mbps && !c.value.port_mbps)
const limits = computed(() =>
  [
    c.value.clients_limited_by && t(`capacity.limit.clients.${c.value.clients_limited_by}`),
    c.value.channels_limited_by && t(`capacity.limit.channels.${c.value.channels_limited_by}`),
  ]
    .filter(Boolean)
    .join(' '),
)
</script>

<template>
  <div class="flex flex-col gap-4">
    <div class="flex items-start gap-3 rounded-xl border bg-accent/40 p-4">
      <Gauge class="mt-0.5 size-5 shrink-0 text-primary" aria-hidden="true" />
      <div>
        <p class="text-base font-semibold">{{ t('capacity.headline', { clients: c.clients, channels: c.channels }) }}</p>
        <p v-if="limits" class="mt-1 text-sm text-muted-foreground">{{ limits }}</p>
        <p class="mt-1 text-sm text-muted-foreground">{{ t('capacity.estimate') }}</p>
      </div>
    </div>
    <dl class="grid grid-cols-[minmax(8rem,auto)_1fr] gap-x-4 gap-y-1.5 text-sm">
      <dt class="text-muted-foreground">{{ t('capacity.upload') }}</dt>
      <dd>{{ mbps(c.up_mbps) }}</dd>
      <dt class="text-muted-foreground">{{ t('capacity.download') }}</dt>
      <dd>{{ mbps(c.down_mbps) }}</dd>
      <template v-if="c.port_mbps">
        <dt class="text-muted-foreground">{{ t('capacity.portRow') }}</dt>
        <dd>{{ mbps(c.port_mbps) }}</dd>
      </template>
      <template v-if="c.link_mbps">
        <dt class="text-muted-foreground">{{ t('capacity.card') }}</dt>
        <dd>{{ mbps(c.link_mbps) }}</dd>
      </template>
      <dt class="text-muted-foreground">{{ t('capacity.cores') }}</dt>
      <dd>{{ c.cores ?? '-' }}</dd>
      <dt class="text-muted-foreground">{{ t('capacity.memory') }}</dt>
      <dd>
        {{ c.mem_bytes ? fmt.bytes(c.mem_bytes) : '-' }}
        <span v-if="c.reserved_bytes" class="text-muted-foreground">
          {{ t(c.panel_here ? 'capacity.reservedPanel' : 'capacity.reserved', { size: fmt.bytes(c.reserved_bytes) }) }}
        </span>
      </dd>
      <dt class="text-muted-foreground">{{ t('capacity.disk') }}</dt>
      <dd>
        <template v-if="c.disk_free_bytes && c.disk_total_bytes">
          {{ t('capacity.diskOf', { free: fmt.bytes(c.disk_free_bytes), total: fmt.bytes(c.disk_total_bytes) }) }}
        </template>
        <template v-else>{{ c.disk_free_bytes ? fmt.bytes(c.disk_free_bytes) : '-' }}</template>
      </dd>
    </dl>
    <p v-if="assumed" role="alert" class="rounded-lg bg-destructive/10 px-3 py-2.5 text-sm text-destructive">
      {{ t('capacity.speedAssumed') }}
    </p>
    <p v-else-if="c.speed_error" role="alert" class="rounded-lg bg-destructive/10 px-3 py-2.5 text-sm text-destructive">
      {{ t('capacity.speedFailed') }}
    </p>
    <p class="text-xs text-muted-foreground">{{ t('capacity.rules') }}</p>
  </div>
</template>
