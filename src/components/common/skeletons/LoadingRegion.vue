<script setup lang="ts">
import { useI18n } from 'vue-i18n'

/**
 * Wraps loading placeholders: aria-busy plus one screen reader "Loading" for the whole region,
 * so the bars inside stay silent. `bare` drops both when a parent region already has them.
 */
withDefaults(defineProps<{ as?: string; bare?: boolean }>(), { as: 'div' })
const { t } = useI18n()
</script>

<template>
  <component :is="as" v-if="bare"><slot /></component>
  <component :is="as" v-else aria-busy="true">
    <span class="sr-only">{{ t('common.loading') }}</span>
    <slot />
  </component>
</template>
