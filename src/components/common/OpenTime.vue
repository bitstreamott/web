<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { useFormat } from '@/composables/useFormat'

/**
 * Server side open time of a connection (control + node first byte), like "0.4 s". The tooltip
 * splits it. Null halves (older nodes, not reported yet) show a dash.
 */
const props = defineProps<{ controlMs?: number | null; nodeMs?: number | null }>()
const { t } = useI18n()
const fmt = useFormat()
const total = computed(() => (props.controlMs != null && props.nodeMs != null ? props.controlMs + props.nodeMs : null))
const sec = (ms: number) => fmt.number(ms / 1000, { minimumFractionDigits: 1, maximumFractionDigits: 1 })
</script>

<template>
  <span v-if="total != null" class="tabular" :title="t('ops.conns.openTimeSplit', { control: controlMs, node: nodeMs })">
    {{ t('ops.conns.openTimeValue', { s: sec(total) }) }}
  </span>
  <span v-else class="text-muted-foreground" :title="t('ops.conns.openTimeNone')">-</span>
</template>
